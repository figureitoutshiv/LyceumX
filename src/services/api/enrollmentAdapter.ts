import { isSupabaseConfigured, requireSupabase } from "../../lib/supabase/client";

const mockKey = "lyceumx-enrolled-courses";
function readMock(): string[] {
  try { return JSON.parse(localStorage.getItem(mockKey) ?? "[]") as string[]; }
  catch { return []; }
}
export const enrollmentAdapter = {
  async list(): Promise<string[]> {
    if (!isSupabaseConfigured) return readMock();
    const { data, error } = await requireSupabase().rpc("get_my_enrollments");
    if (error) throw new Error(error.message);
    return (data ?? []).map(row => row.course_slug);
  },
  async enroll(courseSlug: string): Promise<void> {
    if (!isSupabaseConfigured) {
      const current = readMock();
      if (!current.includes(courseSlug)) localStorage.setItem(mockKey, JSON.stringify([...current, courseSlug]));
      return;
    }
    const { error } = await requireSupabase().rpc("enroll_in_course", { p_course_slug: courseSlug });
    if (error) throw new Error(error.message);
  },
  async unenroll(courseSlug: string, deleteData: boolean): Promise<void> {
    if (!isSupabaseConfigured) {
      localStorage.setItem(mockKey, JSON.stringify(readMock().filter(item => item !== courseSlug)));
      return;
    }
    const { error } = await requireSupabase().rpc("unenroll_from_course", { p_course_slug: courseSlug, p_delete_data: deleteData });
    if (error) throw new Error(error.message);
  },
};
