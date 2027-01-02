import { requireSupabase } from "../../lib/supabase/client";
import type { Json } from "../../lib/supabase/database.types";

export type TopicSummary = {
  topic_id: string; topic_slug: string; title: string; course_id: string;
  course_slug: string; course_title: string; published_at: string;
  quiz_count: number; debug_count: number; industry_count: number;
};
export type NextAction = {
  kind: "resume" | "due_reviews" | "concept_errors" | "next_topic" | "start_here";
  reason: string; topic_id: string | null; topic_title: string | null;
  course_slug: string | null; topic_slug: string | null; path: string;
};
export type DashboardData = {
  display_name: string;
  resume: (TopicSummary & { attempt_id: string | null; challenge_id: string | null; action: string; activity_type: string }) | null;
  next_action: NextAction | null;
  recommended: TopicSummary | null;
  due_count: number; latest_topics: TopicSummary[];
  summary: { topics_started: number; topics_completed: number; topics_available: number };
};
export type StudyTask = {
  kind: "resume_quiz" | "resume_debug" | "resume_case" | "review" | "practice" | "debug" | "case" | "topic";
  topic_id: string;
  title: string;
  reason: string;
  path: string | null;
};
export type StudyCalendar = {
  study_date: string;
  next_midnight: string;
  studied_today: boolean;
  streak_days: number;
  study_week: { date: string; studied: boolean }[];
};
export type OverviewData = StudyCalendar & Pick<DashboardData, "display_name" | "due_count" | "latest_topics" | "summary"> & {
  task: StudyTask | null;
};
type CourseOption = { id: string; title: string };
export type ReviewRow = {
  id: string; source_type: "quiz" | "debug"; reason: string; due_at: string;
  topic_id: string; topic_slug: string; title: string; course_id: string;
  course_slug: string; course_title: string; concept: string; label: string;
  last_attempted_at: string | null; challenge_id: string | null;
};
export type ReviewData = {
  due_now: ReviewRow[]; upcoming: ReviewRow[]; courses: CourseOption[]; concepts: string[];
};
export type ReviewItemDetail = {
  item: {
    id: string; source_type: "quiz" | "debug"; reason: string; state: string;
    due_at: string; review_stage: number; source_version_id: string;
  };
  topic: { topic_id: string; topic_slug: string; course_slug: string; course_id: string; title: string };
  release_published: boolean;
  question: {
    id: string; question: string; options: string[]; concept_tag: string;
    difficulty: string; question_type: "single_choice" | "multiple_select"; code_snippet: string | null;
  } | null;
  previous_answer: {
    selected_option: number | number[] | null; correct: boolean | null;
    confidence: string | null; committed_at: string | null;
  } | null;
  challenge: {
    id: string; title: string; description: string; starter_code: string;
    concept_tag: string; difficulty: string;
  } | null;
  previous_submission: { outcome: string | null; state: string; created_at: string } | null;
};
type Concept = { concept: string; n: number; correct: number };
type CourseProgress = CourseOption & { topics: number; started: number; completed: number };
export type ProgressData = {
  topics_started: number; topics_completed: number; quiz_attempts: number;
  quiz: { attempts: number; correct: number; questions_answered: number };
  independent_debug_solves: number; assisted_debug_solves: number;
  solutions_reviewed: number; case_studies_read: number;
  courses: CourseProgress[]; course_options: CourseOption[]; concepts: Concept[];
  history: { id: string; topic_id: string; type: string; at: string; correct: number | null;
    total: number | null; outcome: string | null; title: string; course_slug: string; topic_slug: string }[];
};
export type ModuleProgress = { module_id: string; title: string; topics: number; completed: number;
  quiz_attempts: number; quiz_questions: number; quiz_correct: number; debug_passes: number;
  topic_details: { topic_id: string; title: string; completed: boolean; started: boolean; quiz_attempts: number;
    quiz_questions: number; quiz_correct: number; debug_passes: number; last_activity: string | null }[] };
export type LearningInsights = {
  first_try: { correct: number; n: number };
  confidence: { level: "low" | "medium" | "high"; correct: number; n: number }[];
  retry: { attempts: number; questions_retried: number; recovered: number };
  concepts: { concept: string; correct: number; n: number; questions_retried: number; recovered: number }[];
};
type Rate = { n: number; insufficient_data: boolean };
export type AnalyticsData = {
  quiz_attempts: number; quiz: Rate & { correct: number };
  debug: Rate & { independent: number; hints: number };
  concepts: (Concept & { missed: number; insufficient_data: boolean })[];
  challenges: (Rate & { challenge_id: string; title: string; topic_id: string;
    independent: number; assisted: number; hints: number; other: number })[];
  courses: CourseOption[]; topics: (CourseOption & { course_id: string })[]; versions: number[];
};
export type MasteryActivityTypeDTO = "quiz" | "debug" | "industry" | "interview";
export type MasteryLevelDTO = "0" | "1" | "X";
export type ProgressZoneDTO = "red" | "yellow" | "green";
export type CourseZoneStrategyDTO = "average" | "lowest" | "weighted";
export type MasteryChecklistItem = {
  item_key: string;
  completed: boolean;
  completed_at: string | null;
};
export type TopicMasteryLevel = {
  level: MasteryLevelDTO;
  label: string;
  completed_count: number;
  correct_count: number;
  independent_count: number;
  assisted_count: number;
  min_required: number | null;
  total_available: number | null;
  percentage: number | null;
  met: boolean | null;
  status: "pending_config" | "optional" | "met" | "in_progress" | "not_started";
  checklist_items: MasteryChecklistItem[];
};
export type TopicMasteryActivity = {
  activity_type: MasteryActivityTypeDTO;
  label: string;
  weight: number;
  effective_weight: number;
  is_configured: boolean;
  met: boolean | null;
  percentage: number | null;
  score_contribution: number;
  completed_total: number;
  min_required_total: number | null;
  pool_total: number | null;
  correct_total: number;
  independent_total: number;
  assisted_total: number;
  levels: TopicMasteryLevel[];
};
export type MasteryThresholds = {
  red_max_exclusive: number;
  yellow_max_exclusive: number;
};
export type MasteryCardOptions = {
  show_level_bars_for_case_study: boolean;
  show_level_bars_for_interview: boolean;
};
export type TopicMasteryData = {
  topic_id: string;
  course_id: string;
  course_slug: string;
  course_title: string;
  module_id: string;
  module_title: string;
  title: string;
  slug: string;
  is_done: boolean;
  has_pending_config: boolean;
  score: number;
  percentage: number;
  zone: ProgressZoneDTO;
  weights: Record<MasteryActivityTypeDTO, number>;
  active_weight_sum: number;
  thresholds: MasteryThresholds;
  card_options: MasteryCardOptions;
  activities: TopicMasteryActivity[];
};
export type MasteryLevelBar = {
  level: MasteryLevelDTO;
  completed: number;
  min_required: number;
  percentage: number;
  zone: ProgressZoneDTO;
};
export type ModuleMasteryTopic = {
  topic_id: string;
  slug: string;
  title: string;
  is_done: boolean;
  has_pending_config: boolean;
  score: number;
  percentage: number;
  zone: ProgressZoneDTO;
  level_bars: MasteryLevelBar[];
  completed_activities: number;
  total_activities: number;
};
export type ModuleMasteryData = {
  module_id: string;
  title: string;
  course_id: string;
  course_slug: string;
  course_title: string;
  score: number;
  percentage: number;
  zone: ProgressZoneDTO;
  has_pending_config: boolean;
  weights: Record<MasteryActivityTypeDTO, number>;
  active_weight_sum: number;
  level_bars: MasteryLevelBar[];
  activity_scores: {
    activity_type: MasteryActivityTypeDTO;
    label: string;
    weight: number;
    effective_weight: number;
    is_configured: boolean;
    percentage: number | null;
    score_contribution: number;
  }[];
  topics: ModuleMasteryTopic[];
};
export type CourseMasteryModule = {
  module_id: string;
  title: string;
  topic_count: number;
  topics_done: number;
  score: number;
  percentage: number;
  zone: ProgressZoneDTO;
  has_pending_config: boolean;
  level_bars: MasteryLevelBar[];
};
export type CourseMasteryData = {
  course_id: string;
  course_slug: string;
  title: string;
  score: number;
  percentage: number;
  zone: ProgressZoneDTO;
  strategy: CourseZoneStrategyDTO;
  has_pending_config: boolean;
  topics_done: number;
  topics_total: number;
  modules: CourseMasteryModule[];
};
export type MasterySummaryData = {
  strategy: CourseZoneStrategyDTO;
  courses: {
    course_id: string;
    course_slug: string;
    title: string;
    score: number;
    percentage: number;
    zone: ProgressZoneDTO;
    topics_done: number;
    topics_total: number;
    has_pending_config: boolean;
  }[];
  topics: {
    topic_id: string;
    module_id: string;
    course_id: string;
    course_slug: string;
    title: string;
    percentage: number;
    score: number;
    zone: ProgressZoneDTO;
    is_done: boolean;
    has_pending_config: boolean;
  }[];
};
function decode<T>(data: Json): T {
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Unexpected response from the reporting service.");
  return data as unknown as T;
}
async function response<T>(request: PromiseLike<{ data: Json | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await request;
  if (error) throw new Error(error.message);
  return decode<T>(data);
}
async function arrayResponse<T>(request: PromiseLike<{ data: Json | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await request;
  if (error) throw new Error(error.message);
  if (!Array.isArray(data)) throw new Error("Unexpected response from the reporting service.");
  return data as T[];
}
export const progressAdapter = {
  overview: (timezone: string) =>
    response<OverviewData>(requireSupabase().rpc("get_student_overview", { p_timezone: timezone })),
  progress: (course: string, from: string | null, to: string | null = null) =>
    response<ProgressData>(requireSupabase().rpc("get_student_progress", { p_course_id: course || null, p_from: from, p_to: to })),
  modules: (courseId: string) => arrayResponse<ModuleProgress>(requireSupabase().rpc("get_student_course_modules", { p_course_id: courseId })),
  learningInsights: (course: string, from: string | null, to: string | null = null) =>
    response<LearningInsights>(requireSupabase().rpc("get_student_learning_insights", {
      p_course_id: course || null, p_from: from, p_to: to,
    })),
  review: (course: string, concept: string, activity: "" | "quiz" | "debug") =>
    response<ReviewData>(requireSupabase().rpc("get_review_queue", {
      p_course_id: course || null, p_concept: concept || null, p_activity_type: activity || null,
    })),
  act: (id: string, action: "mark_reviewed" | "snooze" | "dismiss") =>
    response<{ id: string }>(requireSupabase().rpc("act_on_review_item", { p_item_id: id, p_action: action })),
  reviewItem: (id: string) =>
    response<ReviewItemDetail>(requireSupabase().rpc("get_review_item_detail", { p_item_id: id })),
  reviewRetry: (id: string, selected: number | number[]) =>
    response<{ correct: boolean; correct_option: number | number[]; explanation: string;
      misconception: string | null; attempt_id: string;
      review: { id: string; state: string; due_at: string; review_stage: number } }>(
      requireSupabase().rpc("submit_review_retry", { p_item_id: id, p_selected_option: selected }),
    ),
  analytics: (course: string, topic: string, version: string, from: string | null) =>
    response<AnalyticsData>(requireSupabase().rpc("admin_get_content_analytics", {
      p_course_id: course || null, p_topic_id: topic || null, p_version_no: version ? Number(version) : null, p_from: from,
    })),
  topicMastery: (topicId: string) =>
    response<TopicMasteryData>(requireSupabase().rpc("get_topic_mastery_progress", { p_topic_id: topicId })),
  moduleMastery: (courseId: string, moduleId: string) =>
    response<ModuleMasteryData>(requireSupabase().rpc("get_module_mastery_progress", {
      p_course_id: courseId, p_module_id: moduleId,
    })),
  courseMastery: (courseId: string) =>
    response<CourseMasteryData>(requireSupabase().rpc("get_course_mastery_progress", { p_course_id: courseId })),
  masterySummary: () =>
    response<MasterySummaryData>(requireSupabase().rpc("get_student_mastery_summary")),
  setChecklistItem: (
    topicId: string,
    activityType: "industry" | "interview",
    level: MasteryLevelDTO,
    itemKey: string,
    completed: boolean,
  ) =>
    response<TopicMasteryData>(requireSupabase().rpc("set_activity_checklist_item", {
      p_topic_id: topicId,
      p_activity_type: activityType,
      p_level: level,
      p_item_key: itemKey,
      p_completed: completed,
    })),
};
