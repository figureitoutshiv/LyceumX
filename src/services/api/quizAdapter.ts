import { requireSupabase } from "../../lib/supabase/client";
import type { Json } from "../../lib/supabase/database.types";
import type { QuizMode } from "../../types";

export type Selection = number | number[] | null;
export type Confidence = "low" | "medium" | "high" | null;
export interface SafeQuestion {
  id: string;
  question: string;
  options: string[];
  concept_tag: string;
  difficulty: string;
  question_type: "single_choice" | "multiple_select";
  cognitive_type: string;
  code_snippet: string | null;
  timestamp_seconds: number | null;
}
export interface Feedback {
  correct: boolean;
  correct_option: Exclude<Selection, null>;
  explanation: string;
  misconception: string | null;
  revisit_concept?: string;
}
export interface RetryFeedback extends Feedback {
  retry_no: number;
}
export interface Answer {
  question_id: string;
  selected_option: Selection;
  confidence: Confidence;
  flagged: boolean;
  committed_at: string | null;
  feedback: Feedback | null;
}
export interface LiveAttempt {
  id: string;
  guest: boolean;
  mode: QuizMode;
  status: "in_progress" | "submitted" | "abandoned";
  questions: SafeQuestion[];
  answers: Answer[];
  started_at: string;
  timed: boolean;
}
export interface AttemptSummary {
  id: string;
  mode: QuizMode;
  status: LiveAttempt["status"];
  started_at: string;
  score: number | null;
  total: number;
  answered: number;
}
export interface QuizOverview {
  count: number;
  attempts: AttemptSummary[];
}
export interface GradedQuestion extends SafeQuestion, Feedback {
  selected_option: Selection;
  confidence: Confidence;
  flagged: boolean;
}
export interface QuizResult {
  id: string;
  topic_id: string;
  mode: QuizMode;
  score: number;
  total: number;
  submitted_at: string;
  questions: GradedQuestion[];
  concepts: { concept: string; n: number; correct: number }[];
}
export interface ImportReport {
  ok: boolean;
  errors: { row: number; question_id?: string; errors: string[] }[];
  count: number;
  draft_id: string | null;
}
export type ImportMode = "replace_draft" | "append_draft";

function unwrap<T>(response: {
  data: Json | null;
  error: { message: string } | null;
}): T {
  if (response.error) throw new Error(response.error.message);
  if (response.data === null)
    throw new Error("The quiz service returned no data.");
  return response.data as unknown as T;
}

const sampleKey = (topicId: string, id: string) =>
  `lyceumx:quiz-sample:${topicId}:${id}`;
const sessionSamples = new Map<string, LiveAttempt>();
export function readSample(topicId: string, id: string): LiveAttempt | null {
  const key = sampleKey(topicId, id);
  const current = sessionSamples.get(key);
  if (current) return current;
  try {
    const value = sessionStorage.getItem(key);
    return value ? (JSON.parse(value) as LiveAttempt) : null;
  } catch {
    return null;
  }
}
export function storeSample(topicId: string, attempt: LiveAttempt) {
  const key = sampleKey(topicId, attempt.id);
  sessionSamples.set(key, attempt);
  try {
    sessionStorage.setItem(key, JSON.stringify(attempt));
  } catch {
    // The current browser session can still finish the sample.
  }
}
export const quizApi = {
  async overview(topicId: string) {
    return unwrap<QuizOverview>(
      await requireSupabase().rpc("get_quiz_overview", { p_topic_id: topicId }),
    );
  },
  async start(
    topicId: string,
    mode: QuizMode,
    timed = false,
    attemptId?: string,
  ) {
    const attempt = unwrap<LiveAttempt>(
      await requireSupabase().rpc("start_quiz_attempt", {
        p_topic_id: topicId,
        p_mode: mode,
        p_timed: timed,
        ...(attemptId ? { p_attempt_id: attemptId } : {}),
      }),
    );
    if (attempt.guest) {
      attempt.id = `sample-${crypto.randomUUID()}`;
      storeSample(topicId, attempt);
    }
    return attempt;
  },
  async startSession(topicId: string, length: number, attemptId?: string) {
    try {
      return unwrap<LiveAttempt>(
        await requireSupabase().rpc("start_practice_session", {
          p_topic_id: topicId,
          p_length: length,
          ...(attemptId ? { p_attempt_id: attemptId } : {}),
        }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/could not find the function|function .* does not exist|schema cache/i.test(message))
        throw new Error(
          "Short practice sessions are not available on this deployment yet. Apply the latest database migrations, or choose Full assessment to continue.",
        );
      throw error;
    }
  },
  async startNew(topicId: string, length: number, mode: QuizMode, timed: boolean, deleteHistory: boolean) {
    return unwrap<LiveAttempt>(await requireSupabase().rpc("start_new_quiz_attempt", {
      p_topic_id: topicId,
      p_length: length,
      p_mode: mode,
      p_timed: timed,
      p_delete_history: deleteHistory,
    }));
  },
  async save(attemptId: string, answer: Answer) {
    unwrap<{ saved: boolean }>(
      await requireSupabase().rpc("save_quiz_answer", {
        p_attempt_id: attemptId,
        p_question_id: answer.question_id,
        p_selected_option: answer.selected_option,
        p_confidence: answer.confidence,
        p_flagged: answer.flagged,
      }),
    );
  },
  async check(attemptId: string, questionId: string) {
    return unwrap<Feedback>(
      await requireSupabase().rpc("check_practice_answer", {
        p_attempt_id: attemptId,
        p_question_id: questionId,
      }),
    );
  },
  async retryPractice(attemptId: string, questionId: string, selected: Selection, confidence: Confidence) {
    return unwrap<RetryFeedback>(
      await requireSupabase().rpc("retry_practice_answer", {
        p_attempt_id: attemptId,
        p_question_id: questionId,
        p_selected_option: selected,
        p_confidence: confidence,
      }),
    );
  },
  async guestCheck(topicId: string, questionId: string, selected: Selection) {
    const feedback = unwrap<Feedback & { concept_tag?: string }>(
      await requireSupabase().rpc("grade_guest_sample", {
        p_topic_id: topicId,
        p_question_id: questionId,
        p_selected_option: selected,
      }),
    );
    return { ...feedback, revisit_concept: feedback.concept_tag };
  },
  async submit(attemptId: string) {
    return unwrap<QuizResult>(
      await requireSupabase().rpc("submit_quiz_attempt", {
        p_attempt_id: attemptId,
      }),
    );
  },
  async result(attemptId: string) {
    return unwrap<QuizResult>(
      await requireSupabase().rpc("get_quiz_attempt_result", {
        p_attempt_id: attemptId,
      }),
    );
  },
  async importCsv(
    topicId: string,
    headers: string[],
    rows: string[][],
    mode: ImportMode,
    validateOnly: boolean,
  ) {
    return unwrap<ImportReport>(
      await requireSupabase().rpc("admin_import_mcq_csv", {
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
      await requireSupabase().rpc("admin_publish_quiz_activity", {
        p_topic_id: topicId,
      }),
    );
  },
  async adminTopics() {
    const client = requireSupabase();
    const [topics, versions] = await Promise.all([
      client.from("topics").select("id,slug,status").order("position"),
      client
        .from("topic_versions")
        .select("topic_id,title,version_no")
        .order("version_no", { ascending: false }),
    ]);
    if (topics.error || versions.error)
      throw new Error(topics.error?.message ?? versions.error?.message);
    return topics.data!.map((topic) => ({
      ...topic,
      title:
        versions.data!.find((v) => v.topic_id === topic.id)?.title ??
        topic.slug,
    }));
  },
  async draft(topicId: string) {
    const client = requireSupabase();
    const { data, error } = await client
      .from("activity_versions")
      .select("id,version_no")
      .eq("topic_id", topicId)
      .eq("type", "quiz")
      .eq("state", "draft")
      .order("version_no", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const count = await client
      .from("mcq_questions")
      .select("id", { count: "exact", head: true })
      .eq("activity_version_id", data.id);
    if (count.error) throw new Error(count.error.message);
    return { ...data, count: count.count ?? 0 };
  },
};
