"""Authenticated job queue. Each test runs in its own networkless Docker container."""

import concurrent.futures
import hashlib
import hmac
import json
import math
import os
import re
import shutil
import subprocess
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BODY = 160 * 1024
MAX_OUTPUT = 8192
MAX_ACTIVE = 8
MAX_TESTS = 12
CASE_WALL_SECONDS = 8
JOB_WALL_SECONDS = 65
JOB_TTL = 600
IMAGE = os.environ.get("RUNNER_JOB_IMAGE", "lyceumx-python-job:stdlib-v1")
DOCKER = shutil.which("docker")
ENTRYPOINT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,127}$")


def reject_constant(value):
    raise ValueError(f"Non-finite JSON number: {value}")


def loads(data):
    return json.loads(data, parse_constant=reject_constant)


def compare(actual, expected, atol):
    if isinstance(actual, bool) or isinstance(expected, bool):
        return type(actual) is type(expected) and actual == expected
    if isinstance(actual, (int, float)) and isinstance(expected, (int, float)):
        if isinstance(actual, float) and not math.isfinite(actual):
            return False
        if isinstance(expected, float) and not math.isfinite(expected):
            return False
        try:
            return actual == expected if atol is None else abs(actual - expected) <= atol
        except (OverflowError, ValueError):
            return False
    if isinstance(actual, list) and isinstance(expected, list):
        return len(actual) == len(expected) and all(compare(a, b, atol) for a, b in zip(actual, expected))
    if isinstance(actual, dict) and isinstance(expected, dict):
        return actual.keys() == expected.keys() and all(compare(actual[k], expected[k], atol) for k in actual)
    return type(actual) is type(expected) and actual == expected


def unavailable():
    return {"status": "runner_unavailable", "visible_results": [], "hidden_summary": {"passed": 0, "failed": 0}}


def validate(payload):
    if not isinstance(payload, dict):
        raise ValueError("Object required")
    job_id = str(uuid.UUID(payload["job_id"]))
    if payload.get("language") != "python" or payload.get("dependency_profile") != "python-stdlib-v1":
        raise ValueError("Unsupported runner profile")
    code, entrypoint, tests = payload.get("code"), payload.get("entrypoint"), payload.get("test_cases")
    if not isinstance(code, str) or len(code.encode("utf-8")) > 32768:
        raise ValueError("Invalid code length")
    if not isinstance(entrypoint, str) or not ENTRYPOINT.fullmatch(entrypoint) or entrypoint.startswith("__"):
        raise ValueError("Invalid entrypoint")
    if not isinstance(tests, list) or not 1 <= len(tests) <= MAX_TESTS:
        raise ValueError("Invalid test count")
    seen = set()
    for test in tests:
        if not isinstance(test, dict) or not {"id", "args", "expected", "visibility"} <= test.keys():
            raise ValueError("Invalid test")
        test_id = test["id"]
        if not isinstance(test_id, str) or not test_id or len(test_id.encode("utf-8")) > 128 or test_id in seen:
            raise ValueError("Invalid or duplicate test ID")
        seen.add(test_id)
        if not isinstance(test["args"], (list, dict)) or test["visibility"] not in ("visible", "hidden"):
            raise ValueError("Invalid test args or visibility")
        atol = test.get("atol")
        if atol is not None and (isinstance(atol, bool) or not isinstance(atol, (int, float)) or not 0 <= atol <= 1000000):
            raise ValueError("Invalid tolerance")
    if not any(test["visibility"] == "visible" for test in tests):
        raise ValueError("Visible test required")
    return job_id, {"code": code, "entrypoint": entrypoint, "test_cases": tests}


def docker_ready():
    if not DOCKER:
        return False
    try:
        result = subprocess.run([DOCKER, "image", "inspect", IMAGE], stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, timeout=5, check=False)
        return result.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def remove_container(name):
    try:
        subprocess.run([DOCKER, "rm", "-f", name], stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, timeout=5, check=False)
    except (OSError, subprocess.TimeoutExpired):
        pass


def run_case(code, entrypoint, args, timeout):
    """Only the code, function name and this test's inputs enter the container."""
    name = f"lyceumx-test-{uuid.uuid4().hex}"
    command = [DOCKER, "run", "--rm", "--pull", "never", "--name", name, "--network", "none",
               "--read-only", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=8m", "--memory", "128m",
               "--memory-swap", "128m", "--cpus", "1", "--pids-limit", "32", "--cap-drop", "ALL",
               "--security-opt", "no-new-privileges", "--user", "65532:65532", "--init", "-i", IMAGE]
    request = json.dumps({"code": code, "entrypoint": entrypoint, "args": args}, allow_nan=False).encode("utf-8")
    output = bytearray()
    overflow = threading.Event()
    try:
        process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    except OSError:
        return "runner_unavailable", None

    def input_writer():
        try:
            process.stdin.write(request)
            process.stdin.close()
        except (OSError, ValueError):
            pass

    def output_reader():
        try:
            while True:
                chunk = process.stdout.read(4096)
                if not chunk:
                    return
                if len(output) + len(chunk) > MAX_OUTPUT:
                    overflow.set()
                    process.kill()
                    return
                output.extend(chunk)
        except OSError:
            pass

    reader = threading.Thread(target=output_reader, daemon=True)
    writer = threading.Thread(target=input_writer, daemon=True)
    reader.start()
    writer.start()
    try:
        process.wait(timeout=max(0.1, min(CASE_WALL_SECONDS, timeout)))
        reader.join(timeout=1)
        if overflow.is_set() or reader.is_alive():
            return "error", None
        if process.returncode in (124, 137, 142, 152):
            return "timeout", None
        if process.returncode in (125, 126, 127):
            return "runner_unavailable", None
        if process.returncode != 0:
            return "error", None
        response = loads(bytes(output))
        if isinstance(response, dict) and response.get("status") == "ok" and "actual" in response:
            return "ok", response["actual"]
        return "error", None
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=2)
        return "timeout", None
    except (ValueError, OSError, RecursionError):
        return "error", None
    finally:
        if process.poll() is None:
            process.kill()
        remove_container(name)
        reader.join(timeout=1)
        writer.join(timeout=1)
        process.stdout.close()
        process.stdin.close()


def evaluate(payload, execute=run_case):
    visible = []
    hidden = {"passed": 0, "failed": 0}
    overall = "completed"
    deadline = time.monotonic() + JOB_WALL_SECONDS
    for test in payload["test_cases"]:
        remaining = deadline - time.monotonic()
        status, actual = execute(payload["code"], payload["entrypoint"], test["args"], remaining) if remaining > 0 else ("timeout", None)
        if status == "runner_unavailable":
            return unavailable()
        passed = status == "ok" and compare(actual, test["expected"], test.get("atol"))
        if status == "timeout":
            overall = "timeout"
        if test["visibility"] == "visible":
            visible.append({"id": test["id"], "passed": passed,
                            "status": "passed" if passed else "failed" if status == "ok" else status,
                            "actual": actual if status == "ok" else None})
        else:
            hidden["passed" if passed else "failed"] += 1
    return {"status": overall, "visible_results": visible, "hidden_summary": hidden}


class Jobs:
    def __init__(self):
        self.lock = threading.Lock()
        self.items = {}
        self.executor = concurrent.futures.ThreadPoolExecutor(max_workers=2)

    def prune(self):
        expired = [key for key, job in self.items.items() if job["state"] == "completed" and time.monotonic() - job["finished"] > JOB_TTL]
        for key in expired:
            del self.items[key]

    def response(self, job):
        return {"state": job["state"], **({"result": job["result"]} if job["state"] == "completed" else {})}

    def submit(self, job_id, payload):
        digest = hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        with self.lock:
            self.prune()
            if job_id in self.items:
                job = self.items[job_id]
                if job["digest"] != digest:
                    raise ValueError("Job ID already used")
                return self.response(job)
            if sum(job["state"] != "completed" for job in self.items.values()) >= MAX_ACTIVE or len(self.items) >= 256:
                raise RuntimeError("Runner busy")
            self.items[job_id] = {"state": "queued", "digest": digest}
            self.executor.submit(self.work, job_id, payload)
            return {"state": "queued"}

    def work(self, job_id, payload):
        with self.lock:
            self.items[job_id]["state"] = "running"
        try:
            result = evaluate(payload) if docker_ready() else unavailable()
        except Exception:
            # The HTTP response must not contain runner exceptions or submitted source.
            result = {"status": "error", "visible_results": [], "hidden_summary": {"passed": 0, "failed": 0}}
        with self.lock:
            self.items[job_id].update(state="completed", result=result, finished=time.monotonic())

    def get(self, job_id):
        with self.lock:
            self.prune()
            job = self.items.get(job_id)
            return self.response(job) if job else None


class Handler(BaseHTTPRequestHandler):
    server_version = "LyceumXRunner/1"

    def setup(self):
        super().setup()
        self.connection.settimeout(5)

    def log_message(self, *_args):
        pass

    def send_json(self, status, value):
        data = json.dumps(value, allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def authorized(self):
        expected = f"Bearer {self.server.shared_secret}"
        authorized = hmac.compare_digest(self.headers.get("Authorization", "").encode(), expected.encode())
        if not authorized:
            self.send_json(401, {"error": "unauthorized"})
        return authorized

    def do_POST(self):
        if not self.authorized():
            return
        if self.path != "/jobs":
            self.send_json(404, {"error": "not_found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                self.send_json(413, {"error": "invalid_body_size"})
                return
            self.connection.settimeout(5)
            job_id, payload = validate(loads(self.rfile.read(length)))
            self.send_json(200, self.server.jobs.submit(job_id, payload))
        except (ValueError, TypeError, KeyError, RecursionError, UnicodeError):
            self.send_json(400, {"error": "invalid_job"})
        except RuntimeError:
            self.send_json(503, {"error": "runner_busy"})
        except TimeoutError:
            self.send_json(408, {"error": "request_timeout"})

    def do_GET(self):
        if not self.authorized():
            return
        if self.path == "/health":
            ready = docker_ready()
            self.send_json(200 if ready else 503, {"ready": ready})
            return
        try:
            prefix, job_id = self.path.rsplit("/", 1)
            if prefix != "/jobs":
                raise ValueError()
            job = self.server.jobs.get(str(uuid.UUID(job_id)))
            self.send_json(200, job) if job else self.send_json(404, {"error": "not_found"})
        except ValueError:
            self.send_json(404, {"error": "not_found"})


def main():
    secret = os.environ.get("RUNNER_SHARED_SECRET", "")
    if len(secret) < 32:
        raise SystemExit("Set a random RUNNER_SHARED_SECRET of at least 32 characters.")
    server = ThreadingHTTPServer((os.environ.get("RUNNER_BIND", "127.0.0.1"), int(os.environ.get("RUNNER_PORT", "8787"))), Handler)
    server.shared_secret = secret
    server.jobs = Jobs()
    print("LyceumX runner listening; Docker job image required for execution.", flush=True)
    try:
        server.serve_forever()
    finally:
        server.server_close()
        server.jobs.executor.shutdown(wait=True, cancel_futures=True)


if __name__ == "__main__":
    main()
