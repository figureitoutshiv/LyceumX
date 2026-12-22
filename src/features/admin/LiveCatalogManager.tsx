import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { AsyncState, Button, Card, Dialog, FormField, LinkButton, PageTitle, StatusBadge } from "../../components/ui";
import {
  facultyCatalog, type CatalogKind, type FacultyCatalog,
  type FacultyCourse, type FacultyModule, type FacultyTopic,
} from "../../services/api/facultyCatalogAdapter";
import { readLesson } from "../catalog/Lesson";

type Editor = {
  kind: CatalogKind; id: string | null; parent: string; title: string; slug: string; position: number;
  description: string; summary: string; objectives: string; prerequisites: string;
  video: string; minutes: number; language: string; customSlug: boolean;
  lessonProblem: string; lessonExplanation: string;
  exampleTitle: string; exampleBody: string; exampleTakeaway: string;
  checkQuestion: string; checkOptions: string; checkCorrect: number; checkExplanation: string;
};
type Pending = { kind: CatalogKind; id: string; title: string; action: "archive" | "restore" | "delete" | "publish"; archiveInstead?: boolean };
const makeSlug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100).replace(/-$/g, "");
const lines = (s: string) => s.split("\n").map(x => x.trim()).filter(Boolean);
function editorFor(kind: CatalogKind, parent = "", entry?: FacultyCourse | FacultyModule | FacultyTopic): Editor {
  const topic = entry && "metadata" in entry ? entry : undefined;
  const metadata = topic?.metadata;
  const lesson = readLesson(metadata?.lesson);
  return {
    kind, id: entry?.id ?? null, parent, title: metadata?.title ?? (entry && "title" in entry ? entry.title : ""),
    slug: entry?.slug ?? "", position: entry?.position ?? 0,
    description: entry && "description" in entry ? entry.description : "",
    summary: metadata?.summary ?? "", objectives: metadata?.objectives.filter(x => typeof x === "string").join("\n") ?? "",
    prerequisites: metadata?.prerequisites.filter(x => typeof x === "string").join("\n") ?? "",
    video: metadata?.video_url ?? "", minutes: (metadata?.duration_seconds ?? 0) / 60,
    language: metadata?.default_language ?? "Python 3.11", customSlug: Boolean(entry),
    lessonProblem: lesson?.problem ?? "", lessonExplanation: lesson?.explanation ?? "",
    exampleTitle: lesson?.example.title ?? "", exampleBody: lesson?.example.body ?? "",
    exampleTakeaway: lesson?.example.takeaway ?? "",
    checkQuestion: lesson?.quick_check.question ?? "", checkOptions: lesson?.quick_check.options.join("\n") ?? "",
    checkCorrect: lesson?.quick_check.correct ?? 0, checkExplanation: lesson?.quick_check.explanation ?? "",
  };
}
export function LiveCatalogManager() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<FacultyCatalog | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData(await facultyCatalog.load()); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load catalog."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!data) return;
    const id = params.get("editTopic");
    const topic = data.topics.find(t => t.id === id);
    if (topic && topic.status !== "archived") setEditor(editorFor("topic", topic.module_id, topic));
    else if (params.get("new") === "topic") {
      const module = data.modules.find(m => m.status !== "archived" && data.courses.some(c => c.id === m.course_id && c.status !== "archived"));
      if (module) setEditor(editorFor("topic", module.id));
      else setError("Create an active course and module before adding a topic.");
    }
    if (id || params.has("new")) setParams({}, { replace: true });
  }, [data, params, setParams]);
  const open = (next: Editor) => { setError(""); setNotice(""); setEditor(next); };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editor || busy) return;
    setBusy(true); setError("");
    try {
      await facultyCatalog.manage(editor.kind, "save", editor.id, editor.parent || null, {
        title: editor.title.trim(), slug: editor.slug, position: editor.position, description: editor.description,
        summary: editor.summary, objectives: lines(editor.objectives), prerequisites: lines(editor.prerequisites),
        video_url: editor.video || null, duration_seconds: Math.round(editor.minutes * 60), default_language: editor.language,
      });
      setNotice(editor.kind === "topic" ? "Topic metadata saved as a draft. Use Preview & publish to release changes." : "Catalog changes saved.");
      setEditor(null); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save."); }
    finally { setBusy(false); }
  }
  async function saveLesson() {
    if (!editor?.id || busy) return;
    setBusy(true); setError("");
    try {
      const options = lines(editor.checkOptions);
      const empty = !editor.lessonProblem.trim() && !editor.lessonExplanation.trim() && !editor.exampleBody.trim() && !editor.checkQuestion.trim();
      await facultyCatalog.saveLesson(editor.id, empty ? {} : {
        problem: editor.lessonProblem.trim(), explanation: editor.lessonExplanation.trim(),
        example: { title: editor.exampleTitle.trim(), body: editor.exampleBody.trim(), takeaway: editor.exampleTakeaway.trim() },
        quick_check: { question: editor.checkQuestion.trim(), options, correct: Number(editor.checkCorrect), explanation: editor.checkExplanation.trim() },
      });
      setNotice(empty ? "Lesson cleared from the topic draft." : "Lesson saved to the topic draft. Use Preview & publish to release it.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save the lesson."); }
    finally { setBusy(false); }
  }
  async function act(item: Pending) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await facultyCatalog.manage(item.kind, item.archiveInstead ? "archive" : item.action, item.id, null);
      if (editor?.id === item.id) setEditor(null);
      setPending(null); setNotice(`${item.kind} ${item.archiveInstead || item.action === "archive" ? "archived" : item.action === "delete" ? "deleted" : item.action === "restore" ? "restored" : "published"}.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update catalog."); }
    finally { setBusy(false); }
  }
  function controls(kind: CatalogKind, entry: FacultyCourse | FacultyModule | FacultyTopic, parent: string, canDelete: boolean) {
    const title = "metadata" in entry ? entry.metadata?.title ?? entry.slug : entry.title;
    const request = (action: Pending["action"]) => { setError(""); setPending({ kind, id: entry.id, title, action }); };
    return <>
      {entry.status !== "archived" && <Button variant="secondary" onClick={() => open(editorFor(kind, parent, entry))}>Edit {kind}</Button>}
      {entry.status === "draft" && kind !== "topic" && <Button onClick={() => request("publish")}>Publish</Button>}
      {entry.status === "archived" ? <Button variant="secondary" onClick={() => request("restore")}>Restore</Button> :
        <Button variant="ghost" onClick={() => request("archive")}>Archive</Button>}
      {entry.status === "draft" && canDelete && <Button variant="danger" onClick={() => request("delete")}>Delete</Button>}
    </>;
  }
  const matches = (s: string) => s.toLowerCase().includes(search.trim().toLowerCase());
  const patch = (change: Partial<Editor>) => setEditor(current => current ? { ...current, ...change } : current);
  const editingEntry = editor?.id && data
    ? [...data.courses, ...data.modules, ...data.topics].find(entry => entry.id === editor.id)
    : undefined;
  const editingCanDelete = Boolean(editingEntry?.status === "draft" && data && (
    editor?.kind === "course" ? !data.modules.some(m => m.course_id === editor.id) :
      editor?.kind === "module" ? !data.topics.some(t => t.module_id === editor.id) :
        editingEntry && "can_delete" in editingEntry && editingEntry.can_delete
  ));
  function requestEditorAction(action: "archive" | "delete") {
    if (!editor?.id) return;
    setError("");
    setPending({ kind: editor.kind, id: editor.id, title: editor.title, action, archiveInstead: action === "delete" && !editingCanDelete });
  }
  return <>
    <PageTitle title="Course & module structure" detail="Manage the catalog hierarchy and topic metadata. Published content retains its history.">
      <Button onClick={() => open(editorFor("course"))}>New course</Button>
    </PageTitle>
    {notice && <p role="status" className="notice notice-success">{notice}</p>}
    {error && !editor && !pending && <p role="alert" className="notice notice-error">{error}</p>}
    <Card className="filters">
      <FormField label="Search catalog"><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Course, module or topic" /></FormField>
      <label><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> Show archived</label>
    </Card>
    {loading && <AsyncState kind="loading" title="Loading catalog" />}
    {!loading && !data && <AsyncState kind="error" title="Catalog unavailable" detail={error} retry={() => void load()} />}
    {data && !loading && data.courses.filter(c => showArchived || c.status !== "archived").map(c => {
      const modules = data.modules.filter(m => m.course_id === c.id);
      const courseMatch = matches(c.title) || matches(c.slug);
      const visible = modules.filter(m => (showArchived || m.status !== "archived") &&
        (courseMatch || matches(m.title) || data.topics.some(t => t.module_id === m.id && matches(t.metadata?.title ?? t.slug))));
      if (!courseMatch && !visible.length) return null;
      return <section className="section" key={c.id}><Card className="studio-course">
        <div className="studio-head row between wrap"><div><h2>{c.title}</h2><p className="muted">{c.description || c.slug}</p></div><StatusBadge status={c.status} /></div>
        <div className="studio-actions">{controls("course", c, "", modules.length === 0)}</div>
        {c.status !== "archived" && <Button variant="ghost" className="studio-add" onClick={() => open(editorFor("module", c.id))}>+ Add module</Button>}
        <div className="studio-modules">
          {visible.map(m => {
            const topics = data.topics.filter(t => t.module_id === m.id);
            const moduleMatch = courseMatch || matches(m.title);
            const visibleTopics = topics.filter(t => (showArchived || t.status !== "archived") && (moduleMatch || matches(t.metadata?.title ?? t.slug)));
            return <section className="studio-module" key={m.id}>
              <div className="studio-head row between wrap"><h3>{m.position}. {m.title}</h3><StatusBadge status={m.status} /></div>
              <div className="studio-actions">
                {controls("module", m, c.id, topics.length === 0)}
                {m.status !== "archived" && c.status !== "archived" &&
                  <Button variant="ghost" className="studio-add-inline" onClick={() => open(editorFor("topic", m.id))}>+ Add topic</Button>}
              </div>
              <div className="studio-topics">
                {visibleTopics.map(t =>
                  <div className="studio-topic" key={t.id}>
                    <div className="studio-topic-head">
                      <strong className="studio-topic-title">{t.position}. {t.metadata?.title ?? t.slug}</strong>
                      <StatusBadge status={t.status} />
                    </div>
                    <div className="studio-actions studio-topic-actions">
                      {controls("topic", t, m.id, t.can_delete)}
                      {t.status !== "archived" && <>
                        <LinkButton variant="ghost" to={`/admin/topics/${t.id}/edit?step=mcq`}>MCQs</LinkButton>
                        <LinkButton variant="ghost" to={`/admin/topics/${t.id}/edit?step=debug`}>Debug</LinkButton>
                        <LinkButton variant="ghost" to={`/admin/topics/${t.id}/edit?step=industry`}>Industry</LinkButton>
                        <LinkButton variant="secondary" to={`/admin/topics/${t.id}/preview`}>Preview & publish</LinkButton>
                      </>}
                    </div>
                  </div>)}
                {!visibleTopics.length && <p className="muted studio-empty">No topics in this module yet.</p>}
              </div>
            </section>;
          })}
          {!visible.length && <p className="muted studio-empty">No modules in this course yet.</p>}
        </div>
      </Card></section>;
    })}
    {data && !loading && !data.courses.length && <AsyncState title="No courses yet" detail="Create a course to start building your catalog." />}
    {editor && <Dialog title={`${editor.id ? "Edit" : "New"} ${editor.kind}`} onClose={() => { if (!busy) { setEditor(null); setError(""); } }}>
      <form className="stack" onSubmit={e => void save(e)}>
        {editor.kind !== "course" && !editor.id && <FormField label={editor.kind === "module" ? "Course" : "Module"}>
          <select required value={editor.parent} onChange={e => patch({ parent: e.target.value })}>
            <option value="">Select a parent</option>
            {editor.kind === "module" ? data?.courses.filter(c => c.status !== "archived").map(c => <option key={c.id} value={c.id}>{c.title}</option>) :
              data?.modules.filter(m => m.status !== "archived" && data.courses.some(c => c.id === m.course_id && c.status !== "archived"))
                .map(m => <option key={m.id} value={m.id}>{data.courses.find(c => c.id === m.course_id)?.title} / {m.title}</option>)}
          </select>
        </FormField>}
        <FormField label="Title"><input required maxLength={200} data-autofocus placeholder="e.g. Machine Learning" value={editor.title} onChange={e => {
          const title = e.target.value; patch({ title, ...(!editor.customSlug ? { slug: makeSlug(title) } : {}) });
        }} /></FormField>
        <FormField label="URL slug"><input required readOnly={Boolean(editor.id)} placeholder="machine-learning" value={editor.slug}
          onChange={e => patch({ slug: e.target.value, customSlug: true })} /></FormField>
        <FormField label="Display order"><input type="number" inputMode="numeric" required min={0} step={1} placeholder="0" value={editor.position}
          onChange={e => patch({ position: Number(e.target.value) })} /></FormField>
        {editor.kind === "course" && <FormField label="Description"><textarea rows={3} placeholder="Optional summary of the course" value={editor.description} onChange={e => patch({ description: e.target.value })} /></FormField>}
        {editor.kind === "topic" && <>
          <FormField label="Summary"><textarea rows={3} value={editor.summary} onChange={e => patch({ summary: e.target.value })} /></FormField>
          <FormField label="Learning objectives, one per line"><textarea rows={4} value={editor.objectives} onChange={e => patch({ objectives: e.target.value })} /></FormField>
          <FormField label="Prerequisites, one per line"><textarea rows={2} value={editor.prerequisites} onChange={e => patch({ prerequisites: e.target.value })} /></FormField>
          <FormField label="Lecture URL"><input type="url" value={editor.video} onChange={e => patch({ video: e.target.value })} /></FormField>
          <FormField label="Duration in minutes"><input type="number" min={0} step="any" value={editor.minutes} onChange={e => patch({ minutes: Number(e.target.value) })} /></FormField>
          <FormField label="Default language"><input value={editor.language} onChange={e => patch({ language: e.target.value })} /></FormField>
        </>}
        {editor.kind === "topic" && editor.id && <>
          <h3>Lesson</h3>
          <p className="muted">Saved separately to the topic draft, then released from Preview &amp; publish. Markdown is supported. Empty fields leave the lesson without that section.</p>
          <FormField label="The problem"><textarea rows={3} value={editor.lessonProblem} onChange={e => patch({ lessonProblem: e.target.value })} /></FormField>
          <FormField label="Explanation"><textarea rows={4} value={editor.lessonExplanation} onChange={e => patch({ lessonExplanation: e.target.value })} /></FormField>
          <FormField label="Worked example title"><input value={editor.exampleTitle} onChange={e => patch({ exampleTitle: e.target.value })} /></FormField>
          <FormField label="Worked example body"><textarea rows={5} value={editor.exampleBody} onChange={e => patch({ exampleBody: e.target.value })} /></FormField>
          <FormField label="Worked example takeaway"><input value={editor.exampleTakeaway} onChange={e => patch({ exampleTakeaway: e.target.value })} /></FormField>
          <FormField label="Quick check question"><input value={editor.checkQuestion} onChange={e => patch({ checkQuestion: e.target.value })} /></FormField>
          <FormField label="Quick check options, one per line"><textarea rows={4} value={editor.checkOptions} onChange={e => patch({ checkOptions: e.target.value })} /></FormField>
          <FormField label="Correct option index (0 = first option)"><input type="number" min={0} step={1} value={editor.checkCorrect} onChange={e => patch({ checkCorrect: Number(e.target.value) })} /></FormField>
          <FormField label="Quick check explanation"><textarea rows={2} value={editor.checkExplanation} onChange={e => patch({ checkExplanation: e.target.value })} /></FormField>
          <div className="row"><Button type="button" variant="secondary" disabled={busy} onClick={() => void saveLesson()}>Save lesson draft</Button></div>
        </>}
        {error && <p role="alert" className="notice notice-error">{error}</p>}
        {editor.id && editingEntry && <section className="section">
          <h3>Manage {editor.kind}</h3>
          <p className="muted">{editingCanDelete
            ? "Delete permanently removes this unused draft. Archiving keeps it available for restoration."
            : "Delete will archive this entry to preserve its content and history. You can restore it later."}</p>
          <div className="row wrap">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => requestEditorAction("archive")}>Archive {editor.kind}</Button>
            <Button type="button" variant="danger" disabled={busy} onClick={() => requestEditorAction("delete")}>Delete {editor.kind}</Button>
          </div>
        </section>}
        <div className="row end"><Button type="button" variant="secondary" disabled={busy} onClick={() => setEditor(null)}>Cancel</Button>
          <Button type="submit" disabled={busy || !editor.slug || !editor.title.trim()}>{busy ? "Saving…" : "Save"}</Button></div>
      </form>
    </Dialog>}
    {pending && <Dialog title={`${pending.action[0].toUpperCase()}${pending.action.slice(1)} ${pending.kind}?`} onClose={() => { if (!busy) { setPending(null); setError(""); } }}>
      <p><strong>{pending.title}</strong></p>
      <p>{pending.archiveInstead ? "This removes the entry from the student library by archiving it. Its content and history are preserved, and you can restore it." :
        pending.action === "delete" ? "This permanently deletes the unused draft." :
        pending.action === "archive" ? "This hides the entry and its descendants from the student library. History is preserved." :
          pending.action === "restore" ? "Restore this entry. Courses and modules return to draft until published." : "Publish this catalog entry."}</p>
      {error && <p role="alert" className="notice notice-error">{error}</p>}
      <div className="row end"><Button variant="secondary" disabled={busy} onClick={() => { setPending(null); setError(""); }}>Cancel</Button>
        <Button variant={pending.action === "delete" ? "danger" : "primary"} disabled={busy} onClick={() => void act(pending)}>Confirm {pending.action}</Button></div>
    </Dialog>}
  </>;
}
