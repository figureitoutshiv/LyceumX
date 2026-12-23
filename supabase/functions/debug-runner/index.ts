import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable = {
  status: "runner_unavailable",
  visible_results: [],
  hidden_summary: { passed: 0, failed: 0 },
};
const runnerError = { ...unavailable, status: "error" };

function reply(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: cors });
}

function runnerEndpoint() {
  const rawUrl = Deno.env.get("RUNNER_API_URL");
  const secret = Deno.env.get("RUNNER_SHARED_SECRET");
  if (!rawUrl || !secret || secret.length < 32) return null;
  try {
    const url = new URL(rawUrl);
    const local = ["localhost", "127.0.0.1", "host.docker.internal"].includes(
      url.hostname,
    );
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== "https:" && !(local && url.protocol === "http:"))
    )
      return null;
    return { base: url.href.replace(/\/$/, ""), secret };
  } catch {
    return null;
  }
}

type Claim = {
  state: string;
  job_id?: string;
  code?: string;
  entrypoint?: string;
  language?: string;
  dependency_profile?: string;
  test_cases?: unknown[];
};
type RunnerResponse = {
  state: "queued" | "running" | "completed";
  result?: Record<string, unknown>;
};

async function readRunnerResponse(response: Response): Promise<RunnerResponse> {
  if (!response.ok) throw new Error("Runner response unavailable");
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > 256_000) throw new Error("Runner response exceeds limit");
  const body = await response.text();
  if (body.length > 256_000) throw new Error("Runner response exceeds limit");
  const parsed = JSON.parse(body) as RunnerResponse;
  if (
    !["queued", "running", "completed"].includes(parsed.state) ||
    (parsed.state === "completed" &&
      (!parsed.result || typeof parsed.result !== "object"))
  ) {
    throw new Error("Invalid runner response");
  }
  return parsed;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS")
    return new Response(null, { headers: cors });
  if (request.method !== "POST")
    return reply(405, { error: "method_not_allowed" });
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer "))
    return reply(401, { error: "sign_in_required" });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey)
    return reply(503, { error: "service_unavailable" });
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error: authError,
  } = await admin.auth.getUser(authorization.slice(7));
  if (authError || !user) return reply(401, { error: "sign_in_required" });
  let submissionId: string;
  try {
    const body = await request.json();
    submissionId = body?.submission_id;
    if (typeof submissionId !== "string" || !uuid.test(submissionId))
      return reply(400, { error: "invalid_submission" });
  } catch {
    return reply(400, { error: "invalid_submission" });
  }

  const identity = { p_user_id: user.id, p_submission_id: submissionId };
  const { data, error } = await admin.rpc("claim_debug_submission", identity);
  if (error || !data) return reply(403, { error: "submission_unavailable" });
  const claim = data as Claim;
  if (claim.state === "completed" || claim.state === "failed")
    return reply(200, { state: claim.state });
  const complete = async (result: Record<string, unknown>) => {
    const { data: finished, error: finishError } = await admin.rpc(
      "finish_debug_submission",
      { ...identity, p_result: result },
    );
    if (finishError || !finished)
      return reply(502, { error: "runner_result_rejected" });
    return reply(200, {
      state: finished.state,
      code:
        result.status === "runner_unavailable"
          ? "runner_unavailable"
          : undefined,
    });
  };

  const endpoint = runnerEndpoint();
  if (!endpoint) {
    console.error("Python runner configuration is missing or invalid.");
    return complete(unavailable);
  }
  const headers = {
    Authorization: `Bearer ${endpoint.secret}`,
    "Content-Type": "application/json",
  };
  let job: RunnerResponse;
  try {
    const response = await fetch(`${endpoint.base}/jobs/${submissionId}`, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 404) {
      const submitted = await fetch(`${endpoint.base}/jobs`, {
        method: "POST",
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          job_id: claim.job_id,
          code: claim.code,
          entrypoint: claim.entrypoint,
          language: claim.language,
          dependency_profile: claim.dependency_profile,
          test_cases: claim.test_cases,
        }),
      });
      if (submitted.status === 503) return reply(200, { state: "running" });
      job = await readRunnerResponse(submitted);
    } else {
      job = await readRunnerResponse(response);
    }
  } catch {
    console.error("Python runner request failed or returned an invalid response.");
    return complete(unavailable);
  }
  if (job.state !== "completed") return reply(200, { state: "running" });
  const result = await complete(job.result ?? runnerError);
  if (result.status === 502) return complete(runnerError);
  return result;
});
