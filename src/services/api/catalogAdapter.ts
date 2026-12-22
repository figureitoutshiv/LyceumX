import {
  isSupabaseConfigured,
  requireSupabase,
} from "../../lib/supabase/client";
import type { Json, Tables } from "../../lib/supabase/database.types";
import type { Course, Topic, MockState } from "../../types";
import { mockRequest } from "./index";
import { readLesson } from "../../features/catalog/Lesson";

export interface Catalog {
  courses: Course[];
  topics: Topic[];
}

type ActivityCount = {
  activity_version_id: string;
  item_count: number;
  case_minutes: number;
};
type Page<T> = { data: T[] | null; error: { message: string } | null };
const pageSize = 500;

async function readAll<T>(
  readPage: (from: number, to: number) => PromiseLike<Page<T>>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await readPage(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Catalog did not return data.");
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

function stringArray(value: Json): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function safeWebUrl(value: string | null): string {
  if (!value) return "";
  try {
    const parsed = new URL(value);
    return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : "";
  } catch {
    return "";
  }
}

export function findCatalogTopic(
  topics: Topic[],
  id?: string,
): Topic | undefined {
  if (!id) return undefined;
  const exact = topics.find((topic) => topic.id === id);
  const matchingSlugs = topics.filter((topic) => topic.slug === id);
  return exact ?? (matchingSlugs.length === 1 ? matchingSlugs[0] : undefined);
}

// The RPC returns public-release IDs only, even in a faculty session. Use that
// allowlist along with explicit status/parent checks so public pages never show drafts.
export function mapPublishedCatalog(
  courses: Tables<"courses">[],
  modules: Tables<"modules">[],
  topics: Tables<"topics">[],
  metadata: Tables<"topic_versions">[],
  activities: Tables<"activity_versions">[],
  counts: ActivityCount[],
): Catalog {
  const courseMap = new Map(
    courses
      .filter((course) => course.status === "published")
      .map((course) => [course.id, course]),
  );
  const moduleMap = new Map(
    modules
      .filter(
        (module) =>
          module.status === "published" && courseMap.has(module.course_id),
      )
      .map((module) => [module.id, module]),
  );
  const metadataMap = new Map(
    metadata
      .filter((version) => version.status === "published")
      .map((version) => [version.id, version]),
  );
  const countMap = new Map(
    counts.map((count) => [count.activity_version_id, count]),
  );
  const liveActivities = activities.filter(
    (activity) => activity.state === "published" && countMap.has(activity.id),
  );
  const publishedTopics = topics.flatMap((topic): Topic[] => {
    const module = moduleMap.get(topic.module_id);
    const course = module && courseMap.get(module.course_id);
    const version =
      topic.live_metadata_version_id &&
      metadataMap.get(topic.live_metadata_version_id);
    const releases = liveActivities.filter(
      (activity) => activity.topic_id === topic.id,
    );
    if (
      topic.status !== "published" ||
      !course ||
      !module ||
      !version ||
      version.topic_id !== topic.id ||
      !releases.length
    )
      return [];
    const activityCount = (type: "quiz" | "debug" | "industry") => {
      const release = releases.find((activity) => activity.type === type);
      return release ? countMap.get(release.id) : undefined;
    };
    return [
      {
        id: topic.id,
        slug: topic.slug,
        courseId: course.slug,
        moduleId: module.id,
        title: version.title,
        summary: version.summary,
        objectives: stringArray(version.objectives),
        lectureUrl: safeWebUrl(version.video_url),
        duration: Math.ceil(version.duration_seconds / 60),
        prerequisites: stringArray(version.prerequisites).join(", ") || "None",
        order: topic.position,
        language: version.default_language,
        updated: version.updated_at,
        status: topic.status,
        version: `v${version.version_no}`,
        quizCount: activityCount("quiz")?.item_count ?? 0,
        debugCount: activityCount("debug")?.item_count ?? 0,
        caseMinutes: activityCount("industry")?.case_minutes ?? 0,
        lesson: readLesson(version.lesson),
      },
    ];
  });

  const publicCourses = courses
    .filter((course) =>
      publishedTopics.some((topic) => topic.courseId === course.slug),
    )
    .sort((a, b) => a.position - b.position)
    .map(
      (course): Course => ({
        id: course.slug,
        title: course.title,
        description: course.description,
        status: course.status,
        modules: modules
          .filter(
            (module) =>
              module.course_id === course.id &&
              publishedTopics.some((topic) => topic.moduleId === module.id),
          )
          .sort((a, b) => a.position - b.position)
          .map((module) => ({
            id: module.id,
            title: module.title,
            description: "",
          })),
      }),
    );

  return { courses: publicCourses, topics: publishedTopics };
}

export async function loadCatalog(
  mock: Catalog,
  settings: MockState["settings"],
): Promise<Catalog> {
  if (!isSupabaseConfigured) return mockRequest(settings, () => mock);
  const client = requireSupabase();
  const [courses, modules, topics, metadata, activities, counts] =
    await Promise.all([
      readAll((from, to) =>
        client
          .from("courses")
          .select("*")
          .eq("status", "published")
          .order("id")
          .range(from, to),
      ),
      readAll((from, to) =>
        client
          .from("modules")
          .select("*")
          .eq("status", "published")
          .order("id")
          .range(from, to),
      ),
      readAll((from, to) =>
        client
          .from("topics")
          .select("*")
          .eq("status", "published")
          .order("id")
          .range(from, to),
      ),
      readAll((from, to) =>
        client
          .from("topic_versions")
          .select("*")
          .eq("status", "published")
          .order("id")
          .range(from, to),
      ),
      readAll((from, to) =>
        client
          .from("activity_versions")
          .select("*")
          .eq("state", "published")
          .order("id")
          .range(from, to),
      ),
      readAll((from, to) =>
        client
          .rpc("catalog_activity_counts")
          .order("activity_version_id")
          .range(from, to),
      ),
    ]);
  return mapPublishedCatalog(
    courses,
    modules,
    topics,
    metadata,
    activities,
    counts,
  );
}
