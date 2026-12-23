"""Check a configured runner without printing its URL or shared secret."""

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def main():
    base = os.environ.get("RUNNER_API_URL", "").rstrip("/")
    secret = os.environ.get("RUNNER_SHARED_SECRET", "")
    try:
        url = urllib.parse.urlsplit(base)
    except ValueError:
        print("RUNNER_API_URL is invalid.")
        return 1
    local = url.hostname in ("localhost", "127.0.0.1", "host.docker.internal")
    if (not url.hostname or url.username or url.password or url.query or url.fragment
            or not (url.scheme == "https" or (local and url.scheme == "http"))
            or len(secret) < 32):
        print("Set a valid RUNNER_API_URL and a RUNNER_SHARED_SECRET of at least 32 characters.")
        return 1
    request = urllib.request.Request(base + "/health", headers={"Authorization": "Bearer " + secret})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=8) as response:
            result = json.loads(response.read(1024))
        if isinstance(result, dict) and result.get("ready") is True:
            print("Runner is reachable and its Docker worker image is available.")
            return 0
    except urllib.error.HTTPError as error:
        if error.code == 401:
            print("Runner rejected the shared secret.")
        elif error.code == 503:
            print("Runner is reachable but Docker or the worker image is unavailable.")
        else:
            print(f"Runner returned HTTP {error.code}.")
        return 1
    except (OSError, ValueError, urllib.error.URLError):
        print("Could not reach or verify the runner over the configured connection.")
        return 1
    print("Runner did not report readiness.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
