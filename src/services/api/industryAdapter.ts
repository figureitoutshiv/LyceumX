import { requireSupabase } from "../../lib/supabase/client";
import type { Json, Tables } from "../../lib/supabase/database.types";

export type EvidenceType = "documented" | "illustrative";
export type PublishActivity = "quiz" | "debug" | "industry";
export const publishActivities: PublishActivity[] = [
  "quiz",
  "debug",
  "industry",
];
export const activityLabels: Record<PublishActivity, string> = {
  quiz: "MCQs",
  debug: "Debugging",
  industry: "Industry",
};
export const industrySections = [
  { key: "summary", label: "Summary" },
  { key: "problem", label: "The engineering problem" },
  { key: "architecture", label: "Where the algorithm fits" },
  { key: "implementation", label: "Why the algorithm was chosen" },
  { key: "alternatives", label: "Alternatives and tradeoffs" },
  { key: "limitations", label: "Known limitations" },
  { key: "reflection", label: "Engineering reflection" },
] as const;

export type IndustrySection = (typeof industrySections)[number]["key"];
export type IndustryBody = Record<IndustrySection, string> & {
  read_minutes: number;
  audio_path?: string;
  audio_cover_path?: string;
};
export interface IndustrySource {
  title: string;
  url: string;
  published_at: string | null;
  accessed_at: string | null;
  position: number;
}
export interface ArticleContent {
  title: string;
  sector: string;
  evidence_type: EvidenceType;
  structured_body: Json;
  cover_path: string | null;
  audio_path?: string | null;
  alt_text: string;
  reviewed_at: string | null;
  updated_at?: string;
  sources: IndustrySource[];
}
export type IndustryCaseStudy = Tables<"case_studies"> & {
  sources: Tables<"case_sources">[];
};
export interface IndustryDraftForm {
  title: string;
  sector: string;
  evidence_type: EvidenceType;
  structured_body: IndustryBody;
  cover_path: string;
  audio_path: string;
  audio_cover_path: string;
  alt_text: string;
  reviewed_at: string;
  sources: IndustrySource[];
}
export interface PublicCaseStudy {
  version_id: string;
  version_no: number;
  case_study: IndustryCaseStudy;
  topic: {
    id: string;
    slug: string;
    course_slug: string;
    course_title: string;
    metadata: Tables<"topic_versions">;
  };
  read: boolean | null;
  completed_at: string | null;
}
export type SavedIndustryDraft = {
  version_id: string;
  version_no: number;
  case_study: IndustryCaseStudy;
};
export interface MetadataReadiness {
  draft: Tables<"topic_versions"> | null;
  live: Tables<"topic_versions"> | null;
  candidate: Tables<"topic_versions"> | null;
  valid: boolean;
  blocking_errors: string[];
  warnings: string[];
}
interface PreviewQuestion {
  id: string;
  external_id: string;
  question: string;
  options: string[];
  concept_tag: string;
  difficulty: string;
  question_type: string;
  code_snippet: string | null;
}
interface PreviewChallenge {
  id: string;
  external_id: string;
  title: string;
  description: string;
  starter_code: string;
  entrypoint: string;
  difficulty: string;
  concept_tag: string;
  hint_count: number;
  visible_test_count: number;
}
export interface VersionReadiness {
  id: string;
  version_no: number;
  state: Tables<"activity_versions">["state"];
  item_count: number;
  ready: boolean;
  blocking_errors: string[];
  warnings: string[];
  preview: {
    questions?: PreviewQuestion[];
    challenges?: PreviewChallenge[];
    case_study?: IndustryCaseStudy | null;
  };
}
export interface ActivityReadiness {
  type: PublishActivity;
  draft: VersionReadiness | null;
  live: VersionReadiness | null;
  candidate_version_id: string | null;
  ready: boolean;
  blocking_errors: string[];
  warnings: string[];
}
export interface PublishReadiness {
  topic_id: string;
  topic_slug: string;
  topic_status: string;
  course_slug: string;
  course_title: string;
  module_title: string;
  metadata: MetadataReadiness;
  activities: ActivityReadiness[];
  can_publish: boolean;
  alignment?: ReleaseAlignment;
}
export interface ReleaseAlignment {
  topic_id: string;
  topic_slug: string;
  metadata_version_id: string | null;
  metadata_title: string | null;
  metadata_summary: string | null;
  objectives: Json;
  live_metadata_version_id: string | null;
  live_title: string | null;
  subject_changed: boolean;
  retained_activities: PublishActivity[];
  quiz_concepts: string[];
  debug_concepts: string[];
  case_title: string | null;
  requires_acknowledgement: boolean;
  acknowledged: boolean;
  acknowledgement_id: string | null;
  acknowledged_at: string | null;
  warnings: string[];
}
export interface ReleaseAcknowledgement {
  id: string;
  metadata_version_id: string;
  created_at: string;
}
export interface PublishResult {
  request_id: string;
  topic_id: string;
  metadata_version_id: string;
  previous_metadata_version_id: string | null;
  activities: {
    type: PublishActivity;
    version_id: string;
    version_no: number;
    item_count: number;
    promoted: boolean;
    archived_version_id: string | null;
  }[];
}

function unwrap<T>(response: {
  data: Json | null;
  error: { message: string } | null;
}): T {
  if (response.error) throw new Error(response.error.message);
  if (response.data === null)
    throw new Error("The industry service returned no data.");
  return response.data as unknown as T;
}

export function readIndustryBody(body: Json): IndustryBody {
  const source =
    body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const sections = Object.fromEntries(
    industrySections.map(({ key }) => [
      key,
      typeof source[key] === "string" ? source[key] : "",
    ]),
  ) as Record<IndustrySection, string>;
  const minutes = source.read_minutes;
  return {
    ...sections,
    read_minutes:
      typeof minutes === "number" && Number.isFinite(minutes)
        ? Math.min(120, Math.max(1, Math.round(minutes)))
        : 6,
    ...(typeof source.audio_path === "string" ? { audio_path: source.audio_path } : {}),
    ...(typeof source.audio_cover_path === "string" ? { audio_cover_path: source.audio_cover_path } : {}),
  };
}

export function industryForm(
  study?: IndustryCaseStudy | null,
): IndustryDraftForm {
  return {
    title: study?.title ?? "",
    sector: study?.sector ?? "",
    evidence_type: study?.evidence_type ?? "illustrative",
    structured_body: readIndustryBody(study?.structured_body ?? null),
    cover_path: study?.cover_path ?? "",
    audio_path: (study?.structured_body as Record<string, unknown> | undefined)?.audio_path as string ?? "",
    audio_cover_path: (study?.structured_body as Record<string, unknown> | undefined)?.audio_cover_path as string ?? "",
    alt_text: study?.alt_text ?? "",
    reviewed_at: study?.reviewed_at?.slice(0, 10) ?? "",
    sources:
      study?.sources.map((source, i) => ({
        title: source.title,
        url: source.url,
        published_at: source.published_at?.slice(0, 10) ?? null,
        accessed_at: source.accessed_at.slice(0, 10),
        position: i,
      })) ?? [],
  };
}

export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (
    !raw ||
    !/^https?:\/\//i.test(raw) ||
    /[\s\\]/.test(raw) ||
    [...raw].some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    return null;
  try {
    const url = new URL(raw);
    if (
      (url.protocol !== "https:" && url.protocol !== "http:") ||
      !url.hostname ||
      url.username ||
      url.password
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

export const industryApi = {
  async uploadAudio(topicId: string, file: File) {
    if (!file.type.startsWith("audio/")) throw new Error("Choose an audio file.");
    const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "audio";
    const path = `${topicId}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await requireSupabase().storage.from("article-audio").upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw new Error(error.message);
    return requireSupabase().storage.from("article-audio").getPublicUrl(data.path).data.publicUrl;
  },
  async uploadAudioCover(topicId: string, file: File) {
    if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
    const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "image";
    const path = `${topicId}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await requireSupabase().storage.from("article-audio-covers").upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw new Error(error.message);
    return requireSupabase().storage.from("article-audio-covers").getPublicUrl(data.path).data.publicUrl;
  },
  async getCase(topicId: string) {
    const { data, error } = await requireSupabase().rpc(
      "get_public_case_study",
      { p_topic_id: topicId },
    );
    if (error) throw new Error(error.message);
    return data as unknown as PublicCaseStudy | null;
  },
  async markRead(topicId: string, versionId: string, read: boolean) {
    return unwrap<{ read: boolean; completed_at: string | null }>(
      await requireSupabase().rpc("mark_case_study_read", {
        p_topic_id: topicId,
        p_activity_version_id: versionId,
        p_read: read,
      }),
    );
  },
  async readiness(topicId: string) {
    const client = requireSupabase();
    const [report, alignment] = await Promise.all([
      client.rpc("admin_get_publish_readiness", { p_topic_id: topicId }),
      client.rpc("admin_release_alignment", { p_topic_id: topicId }),
    ]);
    const base = unwrap<PublishReadiness>(report);
    if (alignment.error) {
      // Older deployments may not have the alignment function yet. Readiness
      // and previews still work; the combined review is simply omitted.
      if (!/could not find the function|function .* does not exist|schema cache/i.test(alignment.error.message))
        throw new Error(alignment.error.message);
      return base;
    }
    return { ...base, alignment: unwrap<ReleaseAlignment>(alignment) };
  },
  async acknowledge(topicId: string, note: string) {
    return unwrap<ReleaseAcknowledgement>(
      await requireSupabase().rpc("admin_acknowledge_release", {
        p_topic_id: topicId,
        p_note: note,
      }),
    );
  },
  async saveDraft(topicId: string, form: IndustryDraftForm) {
    const { sources, ...fields } = form;
    return unwrap<SavedIndustryDraft>(
      await requireSupabase().rpc("admin_save_industry_draft", {
        p_topic_id: topicId,
        p_case: {
          ...fields,
          structured_body: { ...fields.structured_body, audio_path: fields.audio_path || null, audio_cover_path: fields.audio_cover_path || null },
          cover_path: fields.cover_path.trim() || null,
          reviewed_at: fields.reviewed_at || null,
        },
        p_sources: sources.map((source, position) => ({ ...source, position })),
      }),
    );
  },
  async publish(
    topicId: string,
    requestId: string,
    selected?: PublishActivity[],
  ) {
    return unwrap<PublishResult>(
      await requireSupabase().rpc("admin_publish_topic_atomic", {
        p_topic_id: topicId,
        p_request_id: requestId,
        ...(selected ? { p_activity_types: selected } : {}),
      }),
    );
  },
};
