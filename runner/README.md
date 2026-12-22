# LyceumX Python runner

The HTTP service accepts authenticated jobs and starts an isolated, short-lived container **for each test**. The worker image supports `python-stdlib-v1`. The service compares JSON-compatible return values outside the container, including recursive absolute numeric tolerance. Hidden tests return aggregate pass/fail counts only. Neither expected output nor a shared secret enters a job container. The HTTP service does not execute learner code directly.

## Local development

Prerequisites are Python 3.10+ and a working Docker Engine (Linux containers). From this directory:

```powershell
docker build -t lyceumx-python-job:stdlib-v1 .
$bytes = New-Object byte[] 32
$random = [Security.Cryptography.RandomNumberGenerator]::Create()
$random.GetBytes($bytes)
$random.Dispose()
$env:RUNNER_SHARED_SECRET = [Convert]::ToBase64String($bytes)
py -3 runner_service.py
```

On Linux, use `python3 runner_service.py` and provide a random shared secret through the service's environment. The runner binds to `127.0.0.1:8787` by default. For the local Supabase stack in Docker, bind to the reachable host interface using `RUNNER_BIND` and set the Edge Function environment to the corresponding host URL (e.g. `http://host.docker.internal:8787`). Configure the same `RUNNER_SHARED_SECRET` in both services. Keep it outside the browser and Git.

## Hosted deployment

Deploy the service on a dedicated runner host with a Docker Engine, a prebuilt job image, and a TLS-protected HTTPS endpoint. Keep the host dedicated to sandbox jobs. The service needs access to Docker, which grants substantial host privileges. Run the service with a dedicated account and prefer rootless Docker on Linux. Restrict ingress to the authenticated HTTPS endpoint. The job container runs as UID/GID 65532 with no network, no host mounts, a read-only root filesystem, a small temporary filesystem, dropped capabilities, no privilege escalation, memory/CPU/process/file/output limits, and a three-second Python execution alarm. The host additionally enforces per-container and overall job wall-clock limits and forcibly removes timed-out containers. Each test has a separate container, so hidden inputs cannot be transferred to subsequent visible output.

Set `RUNNER_API_URL` (the HTTPS base URL) and `RUNNER_SHARED_SECRET` as Supabase Edge Function secrets. The deployed `debug-runner` function uses the learner JWT to verify identity and a service credential to claim and complete the learner's submission. The runner never needs a Supabase key. If the runner is unconfigured, unreachable, missing its job image, or has no Docker engine, the lab reports `runner_unavailable` (U13). It does not simulate execution.

## HTTP contract

All requests require `Authorization: Bearer <shared secret>` and use JSON. `POST /jobs` accepts a UUID `job_id`, `language`, `dependency_profile`, `code`, `entrypoint`, and `test_cases` with `id`, `args` (positional array or keyword object), `expected`, `visibility`, and optional `atol`. Retrying the same job ID and payload resumes the existing job. `GET /jobs/:job_id` returns its state. Jobs progress through `queued`, `running`, and `completed`; completed responses contain `result` with `status` (`completed`, `timeout`, `error`, or `runner_unavailable`), `visible_results` (ID, pass/fail, status and actual output), and `hidden_summary` (counts only). The queue limits concurrent work and retains completed results for ten minutes. The Edge Function records terminal results in PostgreSQL.

The runner supports up to twelve tests per challenge, 32 KiB of learner source and 8 KiB of worker output. This is a lightweight V1 container isolation model. Use a hardened dedicated execution environment or microVMs for extensive public multi-tenant deployment. Never run learner code directly with the worker script outside its sandbox container.
