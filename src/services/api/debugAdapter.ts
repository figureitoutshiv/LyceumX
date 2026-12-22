import { requireSupabase } from "../../lib/supabase/client";
import type { Json } from "../../lib/supabase/database.types";
import type { ImportMode } from "./quizAdapter";

export type DebugOutcome =
  | "independent_pass"
  | "assisted_pass"
  | "solution_reviewed"
  | "failed"
  | "timeout"
  | "error";
export type DebugCategory =
  | "independent_pass"
  | "assisted_pass"
  | "solution_reviewed"
  | "incomplete";
export type RunKind = "run" | "submit";
export interface Hint {
  level: number;
  text: string;
}
export interface Reference {
  correct_code: string;
  explanation: string;
}
export interface VisibleResult {
  id: string;
  passed: boolean;
  status: "passed" | "failed" | "timeout" | "error";
  actual: Json;
  args: Json;
  expected: Json;
}
export interface DebugResult {
  status: "completed" | "timeout" | "error" | "runner_unavailable";
  visible_results: VisibleResult[];
  hidden_summary: { passed: number; failed: number };
}
export interface DebugSubmission {
  id: string;
  challenge_id: string;
  request_id: string;
  run_kind: RunKind;
  state: "queued" | "running" | "completed" | "failed";
  outcome: DebugOutcome | null;
  result: DebugResult | null;
  created_at: string;
  completed_at: string | null;
}
export interface DebugChallenge {
  id: string;
  external_id: string;
  title: string;
  description: string;
  starter_code: string;
  language: string;
  dependency_profile: string;
  entrypoint: string;
  difficulty: string;
  bug_type: string;
  concept_tag: string;
  hint_count: number;
  visible_tests: { id: string; description: string }[];
  draft: string | null;
  draft_updated_at: string | null;
  category: DebugCategory;
  unlocked_hints: Hint[];
  revealed: boolean;
  latest_submission: DebugSubmission | null;
}
export interface DebugSummaryChallenge {
  id: string;
  title: string;
  concept_tag: string;
  version: number;
  archived: boolean;
  category: DebugCategory;
  starter_code: string;
  my_code: string;
  reference: Reference | null;
  history: DebugSubmission[];
}
export interface DebugSummaryData {
  counts: {
    independent: number;
    assisted: number;
    solution_viewed: number;
    incomplete: number;
  };
  challenges: DebugSummaryChallenge[];
}
export interface DebugImportReport {
  ok: boolean;
  errors: { row: number; challenge_id?: string; errors: string[] }[];
  count: number;
  draft_id: string | null;
}

function unwrap<T>(response: {
  data: Json | null;
  error: { message: string } | null;
}): T {
  if (response.error) throw new Error(response.error.message);
  if (response.data === null)
    throw new Error("The debugging service returned no data.");
  return response.data as unknown as T;
}

export const debugApi = {
  async challenges(topicId: string) {
    return unwrap<DebugChallenge[]>(
      await requireSupabase().rpc("get_debug_challenges", {
        p_topic_id: topicId,
      }),
    );
  },
  async save(challengeId: string, code: string) {
    return unwrap<{ saved: boolean; updated_at: string }>(
      await requireSupabase().rpc("save_debug_draft", {
        p_challenge_id: challengeId,
        p_code: code,
      }),
    );
  },
  async hint(challengeId: string, level: number) {
    return unwrap<Hint>(
      await requireSupabase().rpc("request_debug_hint", {
        p_challenge_id: challengeId,
        p_level: level,
      }),
    );
  },
  async reveal(challengeId: string) {
    return unwrap<Reference>(
      await requireSupabase().rpc("reveal_debug_solution", {
        p_challenge_id: challengeId,
      }),
    );
  },
  async create(
    challengeId: string,
    requestId: string,
    code: string,
    kind: RunKind,
  ) {
    return unwrap<DebugSubmission>(
      await requireSupabase().rpc("create_debug_submission", {
        p_challenge_id: challengeId,
        p_request_id: requestId,
        p_code: code,
        p_run_kind: kind,
      }),
    );
  },
  async submission(submissionId: string) {
    return unwrap<DebugSubmission>(
      await requireSupabase().rpc("get_debug_submission", {
        p_submission_id: submissionId,
      }),
    );
  },
  async advance(submissionId: string) {
    const { error } = await requireSupabase().functions.invoke("debug-runner", {
      body: { submission_id: submissionId },
    });
    if (error)
      throw new Error("Runner connection unavailable. Retry this submission.");
  },
  async summary(topicId: string) {
    return unwrap<DebugSummaryData>(
      await requireSupabase().rpc("get_debug_summary", { p_topic_id: topicId }),
    );
  },
  async importCsv(
    topicId: string,
    headers: string[],
    rows: string[][],
    mode: ImportMode,
    validateOnly: boolean,
  ) {
    return unwrap<DebugImportReport>(
      await requireSupabase().rpc("admin_import_debug_csv", {
        p_topic_id: topicId,
        p_headers: headers,
        p_rows: rows,
        p_mode: mode,
        p_validate_only: validateOnly,
      }),
    );
  },
  async publish(topicId: string) {
    return unwrap<{ version_id: string; count: number }>(
      await requireSupabase().rpc("admin_publish_debug_activity", {
        p_topic_id: topicId,
      }),
    );
  },
  async draft(topicId: string) {
    const client = requireSupabase();
    const { data, error } = await client
      .from("activity_versions")
      .select("id,version_no")
      .eq("topic_id", topicId)
      .eq("type", "debug")
      .eq("state", "draft")
      .order("version_no", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const count = await client
      .from("code_challenges")
      .select("id", { count: "exact", head: true })
      .eq("activity_version_id", data.id);
    if (count.error) throw new Error(count.error.message);
    return { ...data, count: count.count ?? 0 };
  },
};
