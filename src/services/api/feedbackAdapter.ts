import { isSupabaseConfigured, requireSupabase } from "../../lib/supabase/client";

export type FeedbackCategory = "general" | "bug" | "idea" | "faculty_access";
export type FeedbackEntry = { id: string; category: FeedbackCategory; message: string; created_at: string; user_id?: string };
const demoKey = "lyceumx.feedback.demo";
function readDemo(): FeedbackEntry[] {
  const raw = localStorage.getItem(demoKey);
  return raw ? JSON.parse(raw) as FeedbackEntry[] : [];
}
export const feedbackApi = {
  async submit(userId: string | undefined, category: FeedbackCategory, message: string) {
    if (isSupabaseConfigured) {
      if (!userId) throw new Error("Sign in to submit feedback.");
      const { error } = await requireSupabase().from("workspace_feedback")
        .insert({ user_id: userId, category, message: message.trim() });
      if (error) throw new Error(error.message);
      return;
    }
    const entry = { id: crypto.randomUUID(), category, message: message.trim(), created_at: new Date().toISOString() };
    localStorage.setItem(demoKey, JSON.stringify([entry, ...readDemo()].slice(0, 200)));
  },
  async list(): Promise<FeedbackEntry[]> {
    if (!isSupabaseConfigured) return readDemo();
    const { data, error } = await requireSupabase().from("workspace_feedback")
      .select("id,user_id,category,message,created_at").order("created_at", { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    return data;
  },
};
