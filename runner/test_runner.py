"""Contract tests. No learner code is executed on the test host."""

import json
import secrets
import time
import threading
import unittest
import urllib.error
import urllib.request
import uuid
from http.server import ThreadingHTTPServer
from unittest.mock import patch

from runner_service import Handler, Jobs, compare, evaluate, validate


def fixture():
    return {
        "job_id": str(uuid.uuid4()), "language": "python", "dependency_profile": "python-stdlib-v1",
        "code": "def increment(x):\n    return x + 1", "entrypoint": "increment", "test_cases": [
            {"id": "visible-1", "args": [2], "expected": 3, "visibility": "visible"},
            {"id": "hidden-private", "args": [1001], "expected": 1002, "visibility": "hidden"},
        ],
    }


class RunnerTests(unittest.TestCase):
    def test_authenticated_health_checks_worker_image(self):
        jobs = Jobs()
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.shared_secret = secrets.token_urlsafe(32)
        server.jobs = jobs
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        url = f"http://127.0.0.1:{server.server_port}/health"
        headers = {"Authorization": f"Bearer {server.shared_secret}"}
        try:
            with self.assertRaises(urllib.error.HTTPError) as error:
                urllib.request.urlopen(url, timeout=3)
            self.assertEqual(error.exception.code, 401)
            error.exception.close()
            with patch("runner_service.docker_ready", return_value=True):
                with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=3) as response:
                    self.assertEqual(json.load(response), {"ready": True})
            with patch("runner_service.docker_ready", return_value=False):
                with self.assertRaises(urllib.error.HTTPError) as error:
                    urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=3)
                self.assertEqual(error.exception.code, 503)
                self.assertEqual(json.load(error.exception), {"ready": False})
                error.exception.close()
        finally:
            server.shutdown()
            server.server_close()
            jobs.executor.shutdown(wait=True)
            thread.join(timeout=3)

    def test_numeric_tolerance_and_type_safety(self):
        self.assertTrue(compare({"x": [1.001]}, {"x": [1.0]}, 0.01))
        self.assertFalse(compare(1.1, 1.0, 0.01))
        self.assertFalse(compare(True, 1, None))
        self.assertFalse(compare(float("inf"), 1, None))

    def test_visible_and_hidden_results(self):
        _, payload = validate(fixture())
        result = evaluate(payload, lambda _code, _entrypoint, args, _timeout: ("ok", args[0] + 1))
        self.assertEqual(result["visible_results"], [{"id": "visible-1", "passed": True, "status": "passed", "actual": 3}])
        self.assertEqual(result["hidden_summary"], {"passed": 1, "failed": 0})
        serialized = json.dumps(result)
        for private in ("hidden-private", "1001", "1002"):
            self.assertNotIn(private, serialized)

    def test_failure_and_timeout(self):
        _, payload = validate(fixture())
        failure = evaluate(payload, lambda *_args: ("ok", 0))
        self.assertEqual(failure["hidden_summary"], {"passed": 0, "failed": 1})
        timeout = evaluate(payload, lambda *_args: ("timeout", None))
        self.assertEqual(timeout["status"], "timeout")
        self.assertEqual(timeout["visible_results"][0]["status"], "timeout")
        self.assertEqual(timeout["hidden_summary"], {"passed": 0, "failed": 1})

    def test_disallowed_profile_and_bad_tests(self):
        data = fixture()
        data["dependency_profile"] = "untrusted-image"
        with self.assertRaises(ValueError):
            validate(data)
        data = fixture()
        data["test_cases"][1]["id"] = "visible-1"
        with self.assertRaises(ValueError):
            validate(data)

    def test_authenticated_http_queue_unavailable_without_docker(self):
        jobs = Jobs()
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.shared_secret = secrets.token_urlsafe(32)
        server.jobs = jobs
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f"http://127.0.0.1:{server.server_port}"
        headers = {"Authorization": f"Bearer {server.shared_secret}", "Content-Type": "application/json"}
        data = fixture()
        path = f"{base}/jobs/{data['job_id']}"
        try:
            with self.assertRaises(urllib.error.HTTPError) as error:
                urllib.request.urlopen(path, timeout=3)
            self.assertEqual(error.exception.code, 401)
            error.exception.close()
            with patch("runner_service.docker_ready", return_value=False):
                for _ in range(2):
                    request = urllib.request.Request(f"{base}/jobs", json.dumps(data).encode(), headers)
                    with urllib.request.urlopen(request, timeout=3) as response:
                        self.assertIn(json.load(response)["state"], ("queued", "running", "completed"))
                for _ in range(20):
                    with urllib.request.urlopen(urllib.request.Request(path, headers=headers), timeout=3) as response:
                        result = json.load(response)
                    if result["state"] == "completed":
                        break
                    time.sleep(0.05)
                self.assertEqual(result["result"]["status"], "runner_unavailable")
                self.assertEqual(len(jobs.items), 1)
        finally:
            server.shutdown()
            server.server_close()
            jobs.executor.shutdown(wait=True)
            thread.join(timeout=3)


if __name__ == "__main__":
    unittest.main()
