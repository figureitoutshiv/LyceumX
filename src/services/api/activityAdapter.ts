import { requireSupabase } from "../../lib/supabase/client";

export type ActivityRow = {
  id: string; user_id: string; display_name: string; email: string | null;
  type: "quiz" | "debug"; mode: string; status: string; started_at: string;
  submitted_at: string | null; total: number | null; answered: number | null;
  correct: number | null; outcome: string | null; challenge: string | null;
  course_title: string; topic_title: string; version_no: number; content_state: string;
};
export type ActivityReport = {
  total: number; students: number; submitted_quizzes: number; python_submissions: number;
  rows: ActivityRow[]; courses: { id: string; title: string }[];
};
export type ActivityDetail = {
  questions?: { number: number; question: string; options: string[]; concept: string;
    difficulty: string; code: string | null; selected: number | number[] | null;
    expected: number | number[]; correct: boolean | null; confidence: string | null;
    explanation: string; flagged: boolean }[];
  code?: string; outcome?: string | null; result?: unknown; concept?: string;
  events?: { type: string; at: string }[];
};
export type ActivityFilters = { search: string; course: string; type: string; status: string; from: string; to: string };
export const activityAdapter = {
  async list(filters: ActivityFilters, page: number): Promise<ActivityReport> {
    const { data, error } = await requireSupabase().rpc("admin_get_student_activity", {
      p_search: filters.search.trim(), p_course_id: filters.course || null,
      p_type: filters.type, p_status: filters.status, p_page: page,
      p_from: filters.from ? new Date(filters.from + "T00:00:00Z").toISOString() : null,
      p_to: filters.to ? new Date(Date.parse(filters.to + "T00:00:00Z") + 86400000).toISOString() : null,
    });
    if (error) throw new Error(error.message.includes("schema cache")
      ? "The Activity database migration has not been deployed yet." : error.message);
    return data as unknown as ActivityReport;
  },
  async detail(row: ActivityRow): Promise<ActivityDetail> {
    const { data, error } = await requireSupabase().rpc("admin_get_student_activity_detail", { p_type: row.type, p_id: row.id });
    if (error) throw new Error(error.message);
    return data as unknown as ActivityDetail;
  },
};
