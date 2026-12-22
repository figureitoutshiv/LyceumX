"""Single-test worker. Only run learner code inside the locked-down job container."""

import json
import os
import resource
import signal
import sys

MAX_INPUT = 128 * 1024
MAX_RESULT = 8192


def main():
    # Preserve one protocol descriptor, then suppress learner stdout/stderr at OS level.
    output = os.dup(sys.stdout.fileno())
    with open(os.devnull, "wb") as sink:
        os.dup2(sink.fileno(), sys.stdout.fileno())
        os.dup2(sink.fileno(), sys.stderr.fileno())

    def respond(value):
        data = json.dumps(value, allow_nan=False, ensure_ascii=True).encode("utf-8")
        if len(data) > MAX_RESULT:
            data = b'{"status":"error"}'
        os.write(output, data)

    try:
        raw = sys.stdin.buffer.read(MAX_INPUT + 1)
        if len(raw) > MAX_INPUT:
            raise ValueError("Input too large")
        request = json.loads(raw)
        os.environ.clear()
        resource.setrlimit(resource.RLIMIT_CPU, (3, 3))
        resource.setrlimit(resource.RLIMIT_AS, (96 * 1024 * 1024, 96 * 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_NOFILE, (32, 32))
        resource.setrlimit(resource.RLIMIT_FSIZE, (8192, 8192))
        signal.alarm(3)
        namespace = {"__name__": "__learner__"}
        exec(compile(request["code"], "<learner>", "exec"), namespace)
        function = namespace[request["entrypoint"]]
        arguments = request["args"]
        result = function(**arguments) if isinstance(arguments, dict) else function(*arguments)
        respond({"status": "ok", "actual": result})
    except BaseException:
        # Tracebacks, stdout and arbitrary exceptions must never cross the boundary.
        respond({"status": "error"})
    finally:
        signal.alarm(0)
        os.close(output)


if __name__ == "__main__":
    main()
