import { requireSupabase } from "../../lib/supabase/client";
import type { Json } from "../../lib/supabase/database.types";

export type CatalogKind = "course" | "module" | "topic";
export type CatalogAction = "save" | "publish" | "archive" | "restore" | "delete";
type Status = "draft" | "published" | "archived";
type Entry = { id: string; slug: string; title: string; position: number; status: Status };
export type FacultyCourse = Entry & { description: string };
export type FacultyModule = Entry & { course_id: string };
export type TopicMetadata = {
  title: string; summary: string; objectives: Json[]; prerequisites: Json[];
  video_url: string | null; duration_seconds: number; default_language: string;
  version_no: number; status: Status; lesson?: Json;
};
export type FacultyTopic = Omit<Entry, "title"> & {
  module_id: string; metadata: TopicMetadata | null; has_activities: boolean; can_delete: boolean;
};
export type FacultyCatalog = { courses: FacultyCourse[]; modules: FacultyModule[]; topics: FacultyTopic[] };
function object(data: Json): Record<string, Json | undefined> {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Unexpected catalog response.");
  return data;
}
export const facultyCatalog = {
  async load(): Promise<FacultyCatalog> {
    const { data, error } = await requireSupabase().rpc("admin_get_catalog_structure");
    if (error) throw new Error(error.message);
    return object(data) as unknown as FacultyCatalog;
  },
  async manage(kind: CatalogKind, action: CatalogAction, id: string | null, parent: string | null, data: Json = {}) {
    const result = await requireSupabase().rpc("admin_manage_catalog", {
      p_kind: kind, p_action: action, p_id: id, p_parent_id: parent, p_data: data,
    });
    if (result.error) throw new Error(result.error.message);
    return object(result.data).id as string;
  },
  async saveLesson(topicId: string, lesson: Json) {
    const result = await requireSupabase().rpc("admin_save_lesson", {
      p_topic_id: topicId, p_lesson: lesson,
    });
    if (result.error) throw new Error(result.error.message);
    return object(result.data);
  },
};
