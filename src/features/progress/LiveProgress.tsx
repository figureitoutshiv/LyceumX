import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AsyncState, Button, Card, FormField, LinkButton, PageTitle, formatDate } from "../../components/ui";
import { progressAdapter, type ReviewRow, type TopicSummary } from "../../services/api/progressAdapter";

function useReport<T>(load: () => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    let active = true;
    setState({ loading: true });
    void load().then(data => { if (active) setState({ data, loading: false }); },
      (error: unknown) => { if (active) setState({ loading: false, error: error instanceof Error ? error.message : "Unable to load report." }); });
    return () => { active = false; };
  }, [load, revision]);
  return { ...state, refresh: () => setRevision(n => n + 1) };
}
function ReportState({ loading, error, retry }: { loading: boolean; error?: string; retry: () => void }) {
  return loading ? <AsyncState kind="loading" title="Loading report" /> :
    error ? <AsyncState kind="error" title="Report unavailable" detail={error} retry={retry} /> : null;
}
const topicPath = (t: TopicSummary, activity?: string) =>
  activity ? `/learn/${t.course_slug}/${t.topic_slug}/${activity}` : `/topics/${t.topic_id}`;
const since = (range: string) => range === "all" ? null : new Date(Date.now() - Number(range) * 86400000).toISOString();
function RangeField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <FormField label="Date range"><select value={value} onChange={e => onChange(e.target.value)}>
    <option value="all">All time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option>
  </select></FormField>;
}
function TopicList({ topics }: { topics: TopicSummary[] }) {
  return <Card className="list-card">{topics.length ? topics.map(t =>
    <div className="list-row" key={t.topic_id}><div><Link className="text-link" to={topicPath(t)}>{t.title}</Link>
      <p className="muted">{t.course_title} · {t.quiz_count} quiz · {t.debug_count} debugging · {t.industry_count} case studies</p>
    </div></div>) : <p className="muted">No published topics yet.</p>}</Card>;
}
export function LiveDashboard() {
  const report = useReport(progressAdapter.dashboard);
  const d = report.data;
  if (!d) return <ReportState {...report} retry={report.refresh} />;
  const resume = d.resume;
  const next = resume ?? d.recommended;
  const nextPath = resume?.attempt_id ? `/topics/${resume.topic_id}/quiz/run/${resume.attempt_id}` :
    resume?.challenge_id ? `/learn/${resume.course_slug}/${resume.topic_slug}/debug?challenge=${resume.challenge_id}` :
    next ? topicPath(next, resume?.activity_type === "debug" ? "debug" : resume?.activity_type === "industry" ? "industry" : undefined) : "/library";
  return <>
    <PageTitle title={`Welcome, ${d.display_name}`} detail="Your learning workspace." />
    <Card className="hero-card"><h2>{resume ? "Continue learning" : "Recommended topic"}</h2>
      <p>{next ? `${next.course_title} · ${next.title}` : "Explore the library when topics become available."}</p>
      <LinkButton to={nextPath} variant="secondary">{resume ? "Continue activity" : next ? "Explore topic" : "Browse library"}</LinkButton>
    </Card>
    <section className="section"><h2>Latest topics</h2><TopicList topics={d.latest_topics} /></section>
    <section className="section"><Card><h2>Review queue</h2><p>{d.due_count} items due now</p>
      <LinkButton to="/review" variant="secondary">Open review queue</LinkButton></Card></section>
    <section className="section"><Card><h2>Progress summary</h2>
      <p>{d.summary.topics_started} topics started · {d.summary.topics_completed} of {d.summary.topics_available} completed</p>
      <Link className="text-link" to="/progress">View progress</Link></Card></section>
  </>;
}
export function LiveReviewQueue() {
  const [course, setCourse] = useState("");
  const [concept, setConcept] = useState("");
  const [activity, setActivity] = useState<"" | "quiz" | "debug">("");
  const load = useCallback(() => progressAdapter.review(course, concept, activity), [course, concept, activity]);
  const report = useReport(load);
  const options = useReport(useCallback(() => progressAdapter.review("", "", ""), []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function act(item: ReviewRow, action: "mark_reviewed" | "snooze" | "dismiss") {
    setBusy(true); setError("");
    try { await progressAdapter.act(item.id, action); report.refresh(); options.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update review."); }
    finally { setBusy(false); }
  }
  return <>
    <PageTitle title="Review queue" detail="Revisit saved concepts and debugging challenges." />
    <Card className="filters">
      <FormField label="Course"><select value={course} onChange={e => { setCourse(e.target.value); setConcept(""); }}>
        <option value="">All courses</option>{options.data?.courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
      </select></FormField>
      <FormField label="Concept"><select value={concept} onChange={e => setConcept(e.target.value)}>
        <option value="">All concepts</option>{options.data?.concepts.map(c => <option key={c}>{c}</option>)}
      </select></FormField>
      <FormField label="Activity"><select value={activity} onChange={e => setActivity(e.target.value as typeof activity)}>
        <option value="">All activities</option><option value="quiz">Quiz</option><option value="debug">Debugging</option>
      </select></FormField>
    </Card>
    {error && <p role="alert" className="notice notice-error">{error}</p>}
    <ReportState {...report} retry={report.refresh} />
    {report.data && ([["Due now", report.data.due_now], ["Upcoming", report.data.upcoming]] as const).map(([title, items]) =>
      <section className="section" key={title}><h2>{title} ({items.length})</h2>
        {items.length ? <Card className="list-card">{items.map(i => <div className="list-row" key={i.id}>
          <h3>{i.title}</h3><p>{i.label}</p><small>{i.concept} · {i.reason.replaceAll("_", " ")} · Due {formatDate(i.due_at)}</small>
          {i.last_attempted_at && <p className="muted">Last attempted {formatDate(i.last_attempted_at)}</p>}
          <div className="row wrap">
            <LinkButton variant="secondary" to={`/learn/${i.course_slug}/${i.topic_slug}/${i.source_type}${i.challenge_id ? `?challenge=${i.challenge_id}` : ""}`}>Open activity</LinkButton>
            <Button disabled={busy} onClick={() => void act(i, "mark_reviewed")}>Mark reviewed</Button>
            <Button variant="ghost" disabled={busy} onClick={() => void act(i, "snooze")}>Snooze 3 days</Button>
            <Button variant="ghost" disabled={busy} onClick={() => void act(i, "dismiss")}>Dismiss</Button>
          </div>
        </div>)}</Card> : <AsyncState title={title === "Due now" ? "Nothing due" : "No upcoming items"} />}
      </section>)}
  </>;
}
export function LiveProgressPage() {
  const [course, setCourse] = useState("");
  const [range, setRange] = useState("all");
  const report = useReport(useCallback(() => progressAdapter.progress(course, since(range)), [course, range]));
  const d = report.data;
  return <>
    <PageTitle title="Your progress" detail="Activity completion and assessment results." />
    <Card className="filters"><FormField label="Course"><select value={course} onChange={e => setCourse(e.target.value)}>
      <option value="">All courses</option>{d?.course_options.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
    </select></FormField><RangeField value={range} onChange={setRange} /></Card>
    <ReportState {...report} retry={report.refresh} />
    {d && <>
      <div className="grid three">{[
        ["Topics started", d.topics_started], ["Topics completed", d.topics_completed], ["Quiz attempts", d.quiz_attempts],
        ["Independent debug solves", d.independent_debug_solves], ["Assisted debug solves", d.assisted_debug_solves], ["Case studies read", d.case_studies_read],
      ].map(([label, n]) => <Card key={label}><h3>{label}</h3><strong className="stat">{n}</strong></Card>)}</div>
      <section className="section"><h2>Current course completion</h2><Card>{d.courses.length ? d.courses.map(c =>
        <p key={c.id}>{c.title} · {c.completed} of {c.topics} topics completed · {c.started} started</p>) : <p>No published courses.</p>}</Card></section>
      <section className="section"><h2>Concept accuracy</h2><Card>{d.concepts.length ? d.concepts.map(c =>
        <p key={c.concept}>{c.concept} · {c.correct}/{c.n} correct (n = {c.n})</p>) : <p>No graded answers in this range (n = 0).</p>}</Card></section>
      <section className="section"><h2>Recent activity</h2><Card className="list-card">{d.history.length ? d.history.map(h =>
        <div key={h.id} className="list-row"><Link className="text-link" to={`/learn/${h.course_slug}/${h.topic_slug}/${h.type}`}>{h.title}</Link>
          <p>{h.type} · {h.correct !== null ? `${h.correct}/${h.total}` : h.outcome?.replaceAll("_", " ")} · {formatDate(h.at)}</p>
        </div>) : <p>No activity in this range.</p>}</Card></section>
    </>}
  </>;
}
function rate(value: number, n: number, insufficient: boolean) {
  return insufficient || !n ? `Insufficient data (${value}/${n})` : `${Math.round(value * 100 / n)}% (${value}/${n})`;
}
export function LiveAnalytics() {
  const [course, setCourse] = useState("");
  const [topic, setTopic] = useState("");
  const [version, setVersion] = useState("");
  const [range, setRange] = useState("all");
  const report = useReport(useCallback(() => progressAdapter.analytics(course, topic, version, since(range)), [course, topic, version, range]));
  const d = report.data;
  const [options, setOptions] = useState<typeof d>(undefined);
  useEffect(() => { if (d) setOptions(d); }, [d]);
  return <>
    <PageTitle title="Content analytics" detail="Aggregate outcomes for student activities." />
    <Card className="filters">
      <FormField label="Course"><select value={course} onChange={e => { setCourse(e.target.value); setTopic(""); setVersion(""); }}>
        <option value="">All courses</option>{options?.courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
      </select></FormField>
      <FormField label="Topic"><select value={topic} onChange={e => { setTopic(e.target.value); setVersion(""); }}>
        <option value="">All topics</option>{options?.topics.filter(t => !course || t.course_id === course).map(t =>
          <option key={t.id} value={t.id}>{t.title}</option>)}
      </select></FormField>
      <FormField label="Version"><select value={version} onChange={e => setVersion(e.target.value)}>
        <option value="">All versions</option>{options?.versions.map(v => <option key={v} value={v}>{v}</option>)}
      </select></FormField><RangeField value={range} onChange={setRange} />
    </Card>
    <ReportState {...report} retry={report.refresh} />
    {d && <>
      <div className="grid three"><Card><h3>Submitted quiz attempts</h3><strong>{d.quiz_attempts}</strong></Card>
        <Card><h3>Quiz accuracy</h3><p>{rate(d.quiz.correct, d.quiz.n, d.quiz.insufficient_data)}</p></Card>
        <Card><h3>Independent debug pass rate</h3><p>{rate(d.debug.independent, d.debug.n, d.debug.insufficient_data)}</p></Card>
        <Card><h3>Hint usage rate</h3><p>{rate(d.debug.hints, d.debug.n, d.debug.insufficient_data)}</p></Card></div>
      <section className="section"><h2>Most missed concepts</h2><Card>{d.concepts.length ? d.concepts.map(c =>
        <p key={c.concept}>{c.concept} · {c.insufficient_data ? "Insufficient data" : `${c.missed} missed`} (n = {c.n})</p>) : <p>Insufficient data</p>}</Card></section>
      <section className="section"><h2>Debugging challenge outcomes</h2><Card>{d.challenges.length ? d.challenges.map(c =>
        <p key={c.challenge_id}>{c.title} · {c.insufficient_data ? "Insufficient data" :
          `${c.independent} independent, ${c.assisted} assisted, ${c.other} other`} (n = {c.n})</p>) : <p>Insufficient data</p>}</Card></section>
    </>}
  </>;
}
