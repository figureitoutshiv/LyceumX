/** Database contract for the Step 5 migrations. */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Enums = {
  user_role: "student" | "admin";
  content_status: "draft" | "published" | "archived";
  activity_type: "quiz" | "debug" | "industry";
  activity_state: "draft" | "ready" | "published" | "archived";
  quiz_mode: "practice" | "test";
  attempt_status: "in_progress" | "submitted" | "abandoned";
  test_visibility: "visible" | "hidden";
  evidence_type: "documented" | "illustrative";
  run_kind: "run" | "submit";
  submission_state: "queued" | "running" | "completed" | "failed";
  progress_state: "not_started" | "in_progress" | "completed";
  review_source: "quiz" | "debug";
  review_state: "due" | "snoozed" | "reviewed" | "dismissed";
  import_kind: "quiz" | "debug" | "industry";
  import_status: "staged" | "validated" | "committed" | "failed";
  publish_action: "publish" | "unpublish" | "archive";
  mastery_activity_type: "quiz" | "debug" | "industry" | "interview";
  mastery_level: "0" | "1" | "X";
  progress_zone: "red" | "yellow" | "green";
};

type Id = { id: string };
type Created = { created_at: string };
type Updated = { updated_at: string };
type RecordDates = Created & Updated;
type Difficulty = "Easy" | "Intermediate" | "Advanced";
type ForeignKey<
  Name extends string,
  Columns extends string[],
  Relation extends string,
  Referenced extends string[] = ["id"],
  OneToOne extends boolean = false,
> = {
  foreignKeyName: Name;
  columns: Columns;
  isOneToOne: OneToOne;
  referencedRelation: Relation;
  referencedColumns: Referenced;
};
type Table<
  Row,
  Required extends keyof Row,
  Relations extends unknown[] = [],
> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: Relations;
};

type Profile = Id &
  RecordDates & { display_name: string; role: Enums["user_role"] };
type Course = Id &
  RecordDates & {
    slug: string;
    title: string;
    description: string;
    position: number;
    status: Enums["content_status"];
  };
type Module = Id &
  RecordDates & {
    course_id: string;
    slug: string;
    title: string;
    position: number;
    status: Enums["content_status"];
  };
type Topic = Id &
  RecordDates & {
    module_id: string;
    slug: string;
    position: number;
    status: Enums["content_status"];
    live_metadata_version_id: string | null;
  };
type TopicVersion = Id &
  RecordDates & {
    topic_id: string;
    version_no: number;
    title: string;
    summary: string;
    objectives: Json;
    video_url: string | null;
    duration_seconds: number;
    prerequisites: Json;
    default_language: string;
    status: Enums["content_status"];
    lesson: Json;
  };
type ActivityVersion = Id &
  RecordDates & {
    topic_id: string;
    type: Enums["activity_type"];
    version_no: number;
    state: Enums["activity_state"];
    published_at: string | null;
  };
type McqQuestion = Id &
  RecordDates & {
    activity_version_id: string;
    external_id: string;
    question: string;
    options: Json;
    concept_tag: string;
    difficulty: Difficulty;
    question_type: "single_choice" | "multiple_select";
    cognitive_type: "recall" | "reasoning" | "code" | "application";
    code_snippet: string | null;
    timestamp_seconds: number | null;
  };
type McqKey = Updated & {
  question_id: string;
  correct_option: Json;
  explanation: string;
  misconception: string | null;
};
type QuizAttempt = Id &
  Updated & {
    user_id: string;
    activity_version_id: string;
    mode: Enums["quiz_mode"];
    status: Enums["attempt_status"];
    question_order: Json;
    started_at: string;
    submitted_at: string | null;
    score: number | null;
    timed: boolean;
  };
type QuizAnswer = Updated & {
  attempt_id: string;
  question_id: string;
  selected_option: Json | null;
  confidence: "low" | "medium" | "high" | null;
  flagged: boolean;
  correct: boolean | null;
  committed_at: string | null;
};
type CodeChallenge = Id &
  RecordDates & {
    activity_version_id: string;
    external_id: string;
    title: string;
    description: string;
    starter_code: string;
    language: string;
    dependency_profile: string;
    entrypoint: string;
    difficulty: Difficulty;
    bug_type: string;
    concept_tag: string;
    hints_meta: Json;
  };
type CodeReference = Updated & {
  challenge_id: string;
  correct_code: string;
  explanation: string;
  hints: Json;
};
type CodeTestCase = Id &
  RecordDates & {
    challenge_id: string;
    external_id: string;
    args: Json;
    expected: Json;
    visibility: Enums["test_visibility"];
    atol: number | null;
  };
type CodeDraft = Updated & {
  user_id: string;
  challenge_id: string;
  code: string;
};
type CodeSubmission = Id &
  RecordDates & {
    user_id: string;
    challenge_id: string;
    request_id: string;
    code: string;
    run_kind: Enums["run_kind"];
    state: Enums["submission_state"];
    result_summary: Json | null;
    outcome: string | null;
    execution_started_at: string | null;
    completed_at: string | null;
  };
type DebugEvent = Id &
  Created & {
    user_id: string;
    challenge_id: string;
    event_type: string;
    event_value: Json | null;
  };
type CaseStudy = Id &
  RecordDates & {
    activity_version_id: string;
    title: string;
    sector: string;
    evidence_type: Enums["evidence_type"];
    structured_body: Json;
    cover_path: string | null;
    alt_text: string;
    reviewed_at: string | null;
  };
type CaseSource = Id &
  Updated & {
    case_study_id: string;
    title: string;
    url: string;
    published_at: string | null;
    accessed_at: string;
    position: number;
  };
type ActivityProgress = Updated & {
  user_id: string;
  topic_id: string;
  activity_version_id: string;
  state: Enums["progress_state"];
  completed_at: string | null;
};
type ReviewItem = Id &
  Updated & {
    user_id: string;
    source_type: Enums["review_source"];
    source_version_id: string;
    question_id: string | null;
    challenge_id: string | null;
    due_at: string;
    reason: string;
    state: Enums["review_state"];
    review_stage: number;
    last_attempt_id: string | null;
  };
type ImportBatch = Id &
  RecordDates & {
    admin_id: string | null;
    draft_version_id: string;
    kind: Enums["import_kind"];
    checksum: string;
    status: Enums["import_status"];
    error_report: Json | null;
  };
type PublishEvent = Id &
  Created & {
    admin_id: string | null;
    topic_id: string;
    request_id: string | null;
    versions: Json;
    action: Enums["publish_action"];
  };

export type Database = {
  public: {
    Tables: {
      workspace_feedback: Table<Id & Created & {
        user_id: string;
        category: "general" | "bug" | "idea" | "faculty_access";
        message: string;
      }, "user_id" | "category" | "message">;
      profiles: Table<
        Profile,
        "id" | "display_name",
        [ForeignKey<"profiles_id_fkey", ["id"], "users", ["id"], true>]
      >;
      courses: Table<Course, "slug" | "title">;
      modules: Table<
        Module,
        "course_id" | "slug" | "title",
        [ForeignKey<"modules_course_id_fkey", ["course_id"], "courses">]
      >;
      topics: Table<
        Topic,
        "module_id" | "slug",
        [
          ForeignKey<"topics_module_id_fkey", ["module_id"], "modules">,
          ForeignKey<
            "topics_live_metadata_fk",
            ["id", "live_metadata_version_id"],
            "topic_versions",
            ["topic_id", "id"]
          >,
        ]
      >;
      topic_versions: Table<
        TopicVersion,
        "topic_id" | "version_no" | "title",
        [ForeignKey<"topic_versions_topic_id_fkey", ["topic_id"], "topics">]
      >;
      activity_versions: Table<
        ActivityVersion,
        "topic_id" | "type" | "version_no",
        [ForeignKey<"activity_versions_topic_id_fkey", ["topic_id"], "topics">]
      >;
      mcq_questions: Table<
        McqQuestion,
        | "activity_version_id"
        | "external_id"
        | "question"
        | "options"
        | "concept_tag"
        | "difficulty"
        | "question_type",
        [
          ForeignKey<
            "mcq_questions_activity_version_id_fkey",
            ["activity_version_id"],
            "activity_versions"
          >,
        ]
      >;
      mcq_keys: Table<
        McqKey,
        "question_id" | "correct_option" | "explanation",
        [
          ForeignKey<
            "mcq_keys_question_id_fkey",
            ["question_id"],
            "mcq_questions",
            ["id"],
            true
          >,
        ]
      >;
      quiz_attempts: Table<
        QuizAttempt,
        "user_id" | "activity_version_id" | "mode",
        [
          ForeignKey<"quiz_attempts_user_id_fkey", ["user_id"], "profiles">,
          ForeignKey<
            "quiz_attempts_activity_version_id_fkey",
            ["activity_version_id"],
            "activity_versions"
          >,
        ]
      >;
      quiz_answers: Table<
        QuizAnswer,
        "attempt_id" | "question_id",
        [
          ForeignKey<
            "quiz_answers_attempt_id_fkey",
            ["attempt_id"],
            "quiz_attempts"
          >,
          ForeignKey<
            "quiz_answers_question_id_fkey",
            ["question_id"],
            "mcq_questions"
          >,
        ]
      >;
      code_challenges: Table<
        CodeChallenge,
        | "activity_version_id"
        | "external_id"
        | "title"
        | "description"
        | "starter_code"
        | "entrypoint"
        | "difficulty"
        | "bug_type"
        | "concept_tag",
        [
          ForeignKey<
            "code_challenges_activity_version_id_fkey",
            ["activity_version_id"],
            "activity_versions"
          >,
        ]
      >;
      code_references: Table<
        CodeReference,
        "challenge_id" | "correct_code" | "explanation",
        [
          ForeignKey<
            "code_references_challenge_id_fkey",
            ["challenge_id"],
            "code_challenges",
            ["id"],
            true
          >,
        ]
      >;
      code_test_cases: Table<
        CodeTestCase,
        "challenge_id" | "external_id" | "args" | "expected",
        [
          ForeignKey<
            "code_test_cases_challenge_id_fkey",
            ["challenge_id"],
            "code_challenges"
          >,
        ]
      >;
      code_drafts: Table<
        CodeDraft,
        "user_id" | "challenge_id" | "code",
        [
          ForeignKey<"code_drafts_user_id_fkey", ["user_id"], "profiles">,
          ForeignKey<
            "code_drafts_challenge_id_fkey",
            ["challenge_id"],
            "code_challenges"
          >,
        ]
      >;
      code_submissions: Table<
        CodeSubmission,
        "user_id" | "challenge_id" | "request_id" | "code" | "run_kind",
        [
          ForeignKey<"code_submissions_user_id_fkey", ["user_id"], "profiles">,
          ForeignKey<
            "code_submissions_challenge_id_fkey",
            ["challenge_id"],
            "code_challenges"
          >,
        ]
      >;
      debug_events: Table<
        DebugEvent,
        "user_id" | "challenge_id" | "event_type",
        [
          ForeignKey<"debug_events_user_id_fkey", ["user_id"], "profiles">,
          ForeignKey<
            "debug_events_challenge_id_fkey",
            ["challenge_id"],
            "code_challenges"
          >,
        ]
      >;
      case_studies: Table<
        CaseStudy,
        "activity_version_id" | "title" | "sector" | "structured_body",
        [
          ForeignKey<
            "case_studies_activity_version_id_fkey",
            ["activity_version_id"],
            "activity_versions",
            ["id"],
            true
          >,
        ]
      >;
      case_sources: Table<
        CaseSource,
        "case_study_id" | "title" | "url",
        [
          ForeignKey<
            "case_sources_case_study_id_fkey",
            ["case_study_id"],
            "case_studies"
          >,
        ]
      >;
      activity_progress: Table<
        ActivityProgress,
        "user_id" | "topic_id" | "activity_version_id",
        [
          ForeignKey<"activity_progress_user_id_fkey", ["user_id"], "profiles">,
          ForeignKey<"activity_progress_topic_id_fkey", ["topic_id"], "topics">,
          ForeignKey<
            "activity_progress_topic_id_activity_version_id_fkey",
            ["topic_id", "activity_version_id"],
            "activity_versions",
            ["topic_id", "id"]
          >,
        ]
      >;
      review_items: Table<
        ReviewItem,
        "user_id" | "source_type" | "source_version_id" | "reason",
        [
          ForeignKey<"review_items_user_id_fkey", ["user_id"], "profiles">,
          ForeignKey<
            "review_items_source_version_id_fkey",
            ["source_version_id"],
            "activity_versions"
          >,
          ForeignKey<
            "review_items_question_id_fkey",
            ["question_id"],
            "mcq_questions"
          >,
          ForeignKey<
            "review_items_challenge_id_fkey",
            ["challenge_id"],
            "code_challenges"
          >,
          ForeignKey<
            "review_items_last_attempt_id_fkey",
            ["last_attempt_id"],
            "quiz_attempts"
          >,
          ForeignKey<
            "review_items_source_version_id_question_id_fkey",
            ["source_version_id", "question_id"],
            "mcq_questions",
            ["activity_version_id", "id"]
          >,
          ForeignKey<
            "review_items_source_version_id_challenge_id_fkey",
            ["source_version_id", "challenge_id"],
            "code_challenges",
            ["activity_version_id", "id"]
          >,
        ]
      >;
      import_batches: Table<
        ImportBatch,
        "draft_version_id" | "kind" | "checksum",
        [
          ForeignKey<"import_batches_admin_id_fkey", ["admin_id"], "profiles">,
          ForeignKey<
            "import_batches_draft_version_id_fkey",
            ["draft_version_id"],
            "activity_versions"
          >,
        ]
      >;
      publish_events: Table<
        PublishEvent,
        "topic_id" | "versions" | "action",
        [
          ForeignKey<"publish_events_admin_id_fkey", ["admin_id"], "profiles">,
          ForeignKey<"publish_events_topic_id_fkey", ["topic_id"], "topics">,
        ]
      >;
      progress_config: Table<
        {
          key: string;
          value: Json;
          updated_by: string | null;
          updated_at: string;
        },
        "key" | "value",
        [ForeignKey<"progress_config_updated_by_fkey", ["updated_by"], "profiles">]
      >;
      topic_activity_criteria: Table<
        {
          id: string;
          topic_id: string;
          activity_type: Enums["mastery_activity_type"];
          level: Enums["mastery_level"];
          min_required: number | null;
          total_available: number | null;
          updated_at: string;
        },
        "topic_id" | "activity_type" | "level",
        [ForeignKey<"topic_activity_criteria_topic_id_fkey", ["topic_id"], "topics">]
      >;
      student_activity_progress: Table<
        {
          user_id: string;
          topic_id: string;
          activity_type: Enums["mastery_activity_type"];
          level: Enums["mastery_level"];
          completed_count: number;
          correct_count: number;
          source: "manual" | "quiz_sync" | "debug_sync" | "industry_sync";
          updated_at: string;
        },
        "user_id" | "topic_id" | "activity_type" | "level",
        [
          ForeignKey<"student_activity_progress_user_id_fkey", ["user_id"], "profiles">,
          ForeignKey<"student_activity_progress_topic_id_fkey", ["topic_id"], "topics">,
        ]
      >;
      student_checklist_items: Table<
        {
          user_id: string;
          topic_id: string;
          activity_type: Enums["mastery_activity_type"];
          level: Enums["mastery_level"];
          item_key: string;
          completed: boolean;
          completed_at: string | null;
          updated_at: string;
        },
        "user_id" | "topic_id" | "activity_type" | "level" | "item_key",
        [
          ForeignKey<"student_checklist_items_user_id_fkey", ["user_id"], "profiles">,
          ForeignKey<"student_checklist_items_topic_id_fkey", ["topic_id"], "topics">,
        ]
      >;
    };
    Views: Record<never, never>;
    Functions: {
      admin_get_student_activity: {
        Args: { p_search?: string; p_course_id?: string | null; p_type?: string; p_status?: string; p_from?: string | null; p_to?: string | null; p_page?: number };
        Returns: Json;
      };
      admin_get_student_activity_detail: { Args: { p_type: string; p_id: string }; Returns: Json };
      admin_get_catalog_structure: { Args: Record<never, never>; Returns: Json };
      admin_manage_catalog: {
        Args: { p_kind: string; p_action: string; p_id?: string | null; p_parent_id?: string | null; p_data?: Json };
        Returns: Json;
      };
      get_student_dashboard: { Args: Record<never, never>; Returns: Json };
      get_student_overview: { Args: { p_timezone: string }; Returns: Json };
      get_my_enrollments: { Args: Record<never, never>; Returns: { course_slug: string; enrolled_at: string }[] };
      enroll_in_course: { Args: { p_course_slug: string }; Returns: Json };
      unenroll_from_course: { Args: { p_course_slug: string; p_delete_data?: boolean }; Returns: Json };
      retry_practice_answer: {
        Args: { p_attempt_id: string; p_question_id: string; p_selected_option: Json; p_confidence?: string | null };
        Returns: Json;
      };
      get_student_learning_insights: {
        Args: { p_course_id?: string | null; p_from?: string | null; p_to?: string | null };
        Returns: Json;
      };
      get_topic_mastery_progress: {
        Args: { p_topic_id: string };
        Returns: Json;
      };
      get_module_mastery_progress: {
        Args: { p_course_id: string; p_module_id: string };
        Returns: Json;
      };
      get_course_mastery_progress: {
        Args: { p_course_id: string };
        Returns: Json;
      };
      get_student_mastery_summary: {
        Args: Record<never, never>;
        Returns: Json;
      };
      set_activity_checklist_item: {
        Args: {
          p_topic_id: string;
          p_activity_type: "industry" | "interview";
          p_level: Enums["mastery_level"];
          p_item_key: string;
          p_completed: boolean;
        };
        Returns: Json;
      };
      get_student_progress: {
        Args: { p_course_id?: string | null; p_from?: string | null; p_to?: string | null };
        Returns: Json;
      };
      get_student_course_modules: { Args: { p_course_id: string }; Returns: Json };
      get_review_queue: {
        Args: { p_course_id?: string | null; p_concept?: string | null; p_activity_type?: "quiz" | "debug" | null };
        Returns: Json;
      };
      act_on_review_item: {
        Args: { p_item_id: string; p_action: string; p_snooze_days?: number };
        Returns: Json;
      };
      get_review_item_detail: {
        Args: { p_item_id: string };
        Returns: Json;
      };
      submit_review_retry: {
        Args: { p_item_id: string; p_selected_option: Json };
        Returns: Json;
      };
      admin_get_content_analytics: {
        Args: { p_course_id?: string | null; p_topic_id?: string | null; p_version_no?: number | null; p_from?: string | null; p_to?: string | null };
        Returns: Json;
      };
      admin_save_industry_draft: {
        Args: { p_topic_id: string; p_case: Json; p_sources: Json };
        Returns: Json;
      };
      get_public_case_study: { Args: { p_topic_id: string }; Returns: Json };
      mark_case_study_read: {
        Args: {
          p_topic_id: string;
          p_activity_version_id: string;
          p_read: boolean;
        };
        Returns: Json;
      };
      admin_get_publish_readiness: {
        Args: { p_topic_id: string };
        Returns: Json;
      };
      admin_release_alignment: {
        Args: { p_topic_id: string };
        Returns: Json;
      };
      admin_acknowledge_release: {
        Args: { p_topic_id: string; p_note: string };
        Returns: Json;
      };
      admin_publish_topic_atomic: {
        Args: {
          p_topic_id: string;
          p_request_id: string;
          p_activity_types?: Enums["activity_type"][];
        };
        Returns: Json;
      };
      admin_save_lesson: {
        Args: { p_topic_id: string; p_lesson: Json };
        Returns: Json;
      };
      grade_guest_sample: {
        Args: { p_topic_id: string; p_question_id: string; p_selected_option: Json };
        Returns: Json;
      };
      start_practice_session: {
        Args: { p_topic_id: string; p_length: number; p_attempt_id?: string | null };
        Returns: Json;
      };
      start_new_quiz_attempt: {
        Args: { p_topic_id: string; p_length: number; p_mode: "practice" | "test"; p_timed?: boolean; p_delete_history?: boolean };
        Returns: Json;
      };
      prepare_new_quiz_attempt: {
        Args: { p_topic_id: string; p_delete_history?: boolean };
        Returns: Json;
      };
      admin_import_debug_csv: {
        Args: {
          p_topic_id: string;
          p_headers: string[];
          p_rows: Json;
          p_mode: string;
          p_validate_only?: boolean;
        };
        Returns: Json;
      };
      admin_publish_debug_activity: {
        Args: { p_topic_id: string };
        Returns: Json;
      };
      get_debug_challenges: { Args: { p_topic_id: string }; Returns: Json };
      save_debug_draft: {
        Args: { p_challenge_id: string; p_code: string };
        Returns: Json;
      };
      create_debug_submission: {
        Args: {
          p_challenge_id: string;
          p_request_id: string;
          p_code: string;
          p_run_kind: Enums["run_kind"];
        };
        Returns: Json;
      };
      get_debug_submission: {
        Args: { p_submission_id: string };
        Returns: Json;
      };
      request_debug_hint: {
        Args: { p_challenge_id: string; p_level: number };
        Returns: Json;
      };
      reveal_debug_solution: {
        Args: { p_challenge_id: string };
        Returns: Json;
      };
      get_debug_summary: { Args: { p_topic_id: string }; Returns: Json };
      claim_debug_submission: {
        Args: { p_user_id: string; p_submission_id: string };
        Returns: Json;
      };
      finish_debug_submission: {
        Args: { p_user_id: string; p_submission_id: string; p_result: Json };
        Returns: Json;
      };
      is_admin: { Args: Record<never, never>; Returns: boolean };
      admin_import_mcq_csv: {
        Args: {
          p_topic_id: string;
          p_headers: string[];
          p_rows: Json;
          p_mode: string;
          p_validate_only?: boolean;
        };
        Returns: Json;
      };
      admin_publish_quiz_activity: {
        Args: { p_topic_id: string };
        Returns: Json;
      };
      start_quiz_attempt: {
        Args: {
          p_topic_id: string;
          p_mode?: Enums["quiz_mode"];
          p_attempt_id?: string;
          p_timed?: boolean;
        };
        Returns: Json;
      };
      save_quiz_answer: {
        Args: {
          p_attempt_id: string;
          p_question_id: string;
          p_selected_option: Json;
          p_confidence: string | null;
          p_flagged: boolean;
        };
        Returns: Json;
      };
      check_practice_answer: {
        Args: { p_attempt_id: string; p_question_id: string };
        Returns: Json;
      };
      submit_quiz_attempt: { Args: { p_attempt_id: string }; Returns: Json };
      get_quiz_attempt_result: {
        Args: { p_attempt_id: string };
        Returns: Json;
      };
      get_quiz_overview: { Args: { p_topic_id: string }; Returns: Json };
      catalog_activity_counts: {
        Args: Record<never, never>;
        Returns: {
          activity_version_id: string;
          item_count: number;
          case_minutes: number;
        }[];
      };
    };
    Enums: Enums;
    CompositeTypes: Record<never, never>;
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
