import { useEffect, useRef, useState } from "react";
import { AsyncState, Button, Card, FormField, PageTitle } from "../../components/ui";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import { activityAdapter, type ActivityDetail, type ActivityFilters, type ActivityReport, type ActivityRow } from "../../services/api/activityAdapter";

const emptyFilters: ActivityFilters = { search: "", course: "", type: "", status: "", from: "", to: "" };
const label = (value: string) => value.replaceAll("_", " ");
const date = (value: string | null) => value ? new Date(value).toLocaleString() : "—";
function score(row: ActivityRow) {
  if (row.type === "debug") return label(row.outcome || row.status);
  if (row.status !== "submitted") return "Not submitted";
  return row.total ? `${row.correct} / ${row.total} (${Math.round((row.correct || 0) / row.total * 100)}%)` : "No questions";
}
function emailDraft(row: ActivityRow) {
  const body = `Hi ${row.display_name},\n\nI reviewed your ${row.type === "quiz" ? row.mode + " quiz" : "Python submission"} for ${row.topic_title} in ${row.course_title}.\nStarted: ${date(row.started_at)}\nResult: ${score(row)}\n${row.type === "quiz" ? "Questions answered: " + row.answered + " / " + row.total + "\n" : ""}\nMy feedback:\n\nSuggested next steps:\n\n`;
  return `mailto:${encodeURIComponent(row.email || "")}?subject=${encodeURIComponent("Feedback on " + row.topic_title)}&body=${encodeURIComponent(body)}`;
}
function AttemptDetail({ row, close }: { row: ActivityRow; close: () => void }) {
  const panel = useRef<HTMLElement>(null);
  const [detail, setDetail] = useState<ActivityDetail>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "start" });
  }, []);
  useEffect(() => {
    let active = true;
    setDetail(undefined); setError("");
    void activityAdapter.detail(row).then(value => { if (active) setDetail(value); },
      (e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Unable to load attempt."); });
    return () => { active = false; };
  }, [row, revision]);
  return <section ref={panel} tabIndex={-1} className="section activity-detail" aria-label="Selected attempt">
    <Card>
      <div className="row between wrap"><div><h2>{row.display_name}</h2><p>{row.email || "Email unavailable"}</p></div>
        <div className="row wrap">{row.email && <a className="button button-primary" href={emailDraft(row)}>Draft email feedback</a>}
          <Button variant="secondary" onClick={close}>Close details</Button></div></div>
      <h3>{row.challenge || row.topic_title}</h3>
      <p>{row.course_title} · {row.topic_title} · Version {row.version_no} · {label(row.content_state)}</p>
      <p>{label(row.mode)} · {label(row.status)} · {score(row)}</p>
      <small>Started {date(row.started_at)} · Finished {date(row.submitted_at)}.
        {row.submitted_at && ` Elapsed time ${Math.max(0, Math.round((Date.parse(row.submitted_at) - Date.parse(row.started_at)) / 60000))} min (includes time away).`}</small>
      {row.type === "quiz" && <p>{row.answered} of {row.total} questions answered.
        {row.status === "submitted" && ` ${(row.total || 0) - (row.answered || 0)} unanswered.`}</p>}
      <small>The email button opens an editable draft in your mail application. It does not send automatically.</small>
    </Card>
    {error ? <AsyncState kind="error" title="Attempt unavailable" detail={error} retry={() => setRevision(n => n + 1)} />
      : !detail ? <AsyncState kind="loading" title="Loading attempt details" />
      : row.type === "quiz" ? <>
        <h3>Question review</h3>
        {detail.questions?.map(q => <Card key={q.number}>
          <div className="row between wrap"><strong>Question {q.number} · {q.selected === null ? "Unanswered" : q.correct === null ? "Not graded" : q.correct ? "Correct" : "Incorrect"}</strong>
            <small>{q.concept} · {q.difficulty} · Confidence {q.confidence || "not provided"}{q.flagged ? " · Flagged" : ""}</small></div>
          <p>{q.question}</p>{q.code && <pre>{q.code}</pre>}
          <ol>{q.options.map((option, index) => {
            const chosen = Array.isArray(q.selected) ? q.selected.includes(index) : q.selected === index;
            const expected = Array.isArray(q.expected) ? q.expected.includes(index) : q.expected === index;
            return <li key={index}>{option}{chosen && <strong> — Student answer</strong>}{expected && <span> · Correct answer</span>}</li>;
          })}</ol>
          <p>{q.explanation}</p>
        </Card>)}
      </> : <Card><h3>Python submission</h3><p>Concept · {detail.concept}</p>
        <pre>{detail.code}</pre><h3>Runner result</h3>
        <pre>{detail.result ? JSON.stringify(detail.result, null, 2) : "No runner result recorded."}</pre>
        <details><summary>Help events before this submission ({detail.events?.length || 0})</summary>
          <p>Includes earlier attempts on this challenge.</p>
          {detail.events?.map((event, i) => <p key={i}>{label(event.type)} · {date(event.at)}</p>)}</details>
      </Card>}
  </section>;
}
export function StudentActivity() {
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(0);
  const [report, setReport] = useState<ActivityReport>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<ActivityRow>();
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    setLoading(true); setError(""); setSelected(undefined);
    void activityAdapter.list(filters, page).then(data => {
      if (active) { setReport(data); setLoading(false); }
    }, (e: unknown) => { if (active) { setError(e instanceof Error ? e.message : "Unable to load activity."); setLoading(false); } });
    return () => { active = false; };
  }, [filters, page, revision]);
  function field(key: keyof ActivityFilters, value: string) { setDraft(previous => ({ ...previous, [key]: value })); }
  if (!isSupabaseConfigured) return <><PageTitle title="Activity" detail="Student assessments and feedback preparation." />
    <AsyncState title="Connect Supabase to view student activity" detail="Student records appear here once the database is connected. No example students are shown." /></>;
  return <>
    <PageTitle title="Activity" detail="Review individual student assessments and prepare email feedback." />
    <Card><form className="activity-filters" onSubmit={e => { e.preventDefault(); setPage(0); setFilters({ ...draft }); }}>
      <FormField label="Student, email or topic"><input value={draft.search} onChange={e => field("search", e.target.value)} placeholder="Search student activity…" /></FormField>
      <FormField label="Course"><select value={draft.course} onChange={e => field("course", e.target.value)}><option value="">All courses</option>{report?.courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></FormField>
      <FormField label="Activity"><select value={draft.type} onChange={e => field("type", e.target.value)}><option value="">All activities</option><option value="quiz">Quiz</option><option value="debug">Python submission</option></select></FormField>
      <FormField label="Status"><select value={draft.status} onChange={e => field("status", e.target.value)}><option value="">All statuses</option>{["in_progress", "submitted", "abandoned", "queued", "running", "completed", "failed"].map(s => <option key={s} value={s}>{label(s)}</option>)}</select></FormField>
      <FormField label="Started from (UTC)"><input type="date" value={draft.from} max={draft.to || undefined} onChange={e => field("from", e.target.value)} /></FormField>
      <FormField label="Started through (UTC)"><input type="date" value={draft.to} min={draft.from || undefined} onChange={e => field("to", e.target.value)} /></FormField>
      <div className="row wrap"><Button type="submit">Apply filters</Button><Button type="button" variant="secondary" onClick={() => { setDraft(emptyFilters); setFilters({ ...emptyFilters }); setPage(0); }}>Reset</Button></div>
    </form></Card>
    {loading ? <AsyncState kind="loading" title="Loading student activity" /> : error ?
      <AsyncState kind="error" title="Activity unavailable" detail={error} retry={() => setRevision(n => n + 1)} /> : report && <>
      <div className="activity-stats">{[["Matching activities", report.total], ["Students", report.students], ["Submitted quizzes", report.submitted_quizzes], ["Python submissions", report.python_submissions]].map(([title, value]) => <Card key={title}><small>{title}</small><h2>{value}</h2></Card>)}</div>
      <small>Totals reflect your filters. Quiz practice and tests are included. Python Run checks, guest samples and faculty previews are excluded.</small>
      {selected && <AttemptDetail key={selected.id} row={selected} close={() => setSelected(undefined)} />}
      {!report.rows.length ? <AsyncState title="No student activity found" detail="Try another date range or search. New attempts appear after students begin an assessment." /> :
        <Card className="table-card activity-table"><table><caption className="sr-only">Student assessment history</caption><thead><tr><th>Student</th><th>Assessment</th><th>Progress / result</th><th>Started</th><th>Details</th></tr></thead>
          <tbody>{report.rows.map(row => <tr key={row.type + row.id}><td><strong>{row.display_name}</strong><small>{row.email || "Email unavailable"}</small></td>
            <td><strong>{row.challenge || row.topic_title}</strong><small>{row.course_title} · {label(row.mode)} · v{row.version_no}</small></td>
            <td><span>{score(row)}</span><small>{row.type === "quiz" ? `${row.answered} / ${row.total} answered · ${label(row.status)}` : label(row.status)}</small></td>
            <td>{date(row.started_at)}</td><td><Button variant="secondary" onClick={() => setSelected(row)} aria-label={`View ${row.display_name}'s ${row.topic_title} attempt`}>View</Button></td></tr>)}</tbody></table></Card>}
      <div className="row between wrap"><small>{report.total ? `${page * 25 + 1}–${Math.min((page + 1) * 25, report.total)} of ${report.total}` : "0 results"}</small>
        <div className="row"><Button variant="secondary" disabled={page === 0} onClick={() => setPage(n => n - 1)}>Previous</Button><Button variant="secondary" disabled={(page + 1) * 25 >= report.total} onClick={() => setPage(n => n + 1)}>Next</Button></div></div>
    </>}
  </>;
}
