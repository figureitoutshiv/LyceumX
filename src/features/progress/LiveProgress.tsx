import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Check, Flame } from "lucide-react";
import { AsyncState, Button, Card, FormField, LinkButton, PageTitle, ProgressStrip, formatDate } from "../../components/ui";
import { preferredTimezone } from "../../lib/preferences";
import { progressAdapter, type ReviewRow, type StudyWeekData, type TopicSummary } from "../../services/api/progressAdapter";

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
    <Link className="topic-row" to={topicPath(t)} key={t.topic_id}><div><h3>{t.title}</h3>
      <small>{t.course_title}</small>
      <div className="row wrap tags"><span>{countLabel(t.quiz_count, "quiz")}</span>
        <span>{countLabel(t.debug_count, "debugging challenge")}</span>
        <span>{countLabel(t.industry_count, "case study")}</span></div>
    </div><ArrowRight size={18} className="trailing" /></Link>) : <p className="muted padded">No published topics yet.</p>}</Card>;
}
function countLabel(count: number, singular: string) {
  const plural = singular === "case study" ? "case studies" : `${singular}s`;
  return `${count} ${count === 1 ? singular : plural}`;
}
function StudyWeek({ data, loading, error, retry }: {
  data?: StudyWeekData; loading: boolean; error?: string; retry: () => void;
}) {
  const start = data ? new Date(`${data.week_start}T12:00:00Z`) : null;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = start ? new Date(start.getTime() + index * 86400000) : null;
    const key = date?.toISOString().slice(0, 10) ?? "";
    return { key, date, active: !!data?.active_dates.includes(key), today: data?.today === key };
  });
  return <Card className="dashboard-streak" aria-labelledby="dashboard-streak-title">
    <div className="dashboard-card-heading">
      <h2 id="dashboard-streak-title">Your streak</h2>
      <span className={`streak-badge ${data?.streak_days ? "is-active" : "is-idle"}`}>
        <Flame size={15} aria-hidden="true" />
        {data ? `${data.streak_days}-day streak` : loading ? "Loading streak" : "Streak unavailable"}
      </span>
    </div>
    {data ? <>
      <div className="streak-week" aria-label="Study activity this week">
        {days.map(({ key, date, active, today }) => <div className={`streak-day${today ? " is-today" : ""}`} key={key}>
          <span className="streak-day-name">{date?.toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })}</span>
          <span className={`streak-day-mark${active ? " is-active" : ""}`} aria-hidden="true">
            {active ? <Check size={14} /> : <span />}
          </span>
          <span className="streak-day-today">{today ? "Today" : "\u00a0"}</span>
          <span className="sr-only">{date?.toLocaleDateString(undefined, { weekday: "long", timeZone: "UTC" })}
            {active ? ", activity recorded" : ", no activity recorded"}{today ? ", today" : ""}</span>
        </div>)}
      </div>
      <p className="muted">Green marks show days with recorded learning activity this week. {data.streak_days
        ? "Complete an activity today to keep your streak going."
        : "Complete an activity today to start a new streak."}</p>
    </> : error ? <div className="streak-unavailable"><p className="muted">Study activity could not be loaded.</p>
      <Button variant="ghost" onClick={retry}>Try again</Button></div>
      : <div className="streak-placeholder" aria-hidden="true" />}
  </Card>;
}
export function LiveDashboard() {
  const report = useReport(progressAdapter.dashboard);
  const timezone = preferredTimezone();
  const week = useReport(useCallback(() => progressAdapter.studyWeek(timezone), [timezone]));
  const d = report.data;
  if (!d) return <ReportState {...report} retry={report.refresh} />;
  const action = d.next_action;
  const resumed = action?.kind === "resume" && d.resume;
  const activityName = resumed
    ? d.resume?.activity_type === "quiz" ? "quiz" : d.resume?.activity_type === "debug" ? "debugging lab" : "case study"
    : null;
  const greetingName = d.display_name.trim().replace(/^(student|learner)\s+/i, "").split(/\s+/)[0] || "there";
  const greeting = d.summary.topics_started > 0 ? "Welcome back" : "Welcome";
  return <div className="dashboard-layout">
    <div className="dashboard-main">
      <PageTitle title={`${greeting}, ${greetingName}`} detail="Pick up where you left off or choose something new to learn." />
      <StudyWeek data={week.data} loading={week.loading} error={week.error} retry={week.refresh} />
      <Card className="hero-card dashboard-task">
        <div className="dashboard-card-heading"><h2>Today's task</h2>
          {resumed && <span className="task-status">In progress</span>}</div>
        {action ? <>
          <small className="task-context">{resumed ? `${d.resume?.course_title} · ${activityName}` : action.reason}</small>
          <h3 className="task-title">{action.topic_title ?? "Your next activity"}</h3>
          <p>{resumed ? `You have an unfinished ${activityName}. Continue from your saved place.` : action.reason}</p>
          <div className="row wrap task-actions">
            <LinkButton to={action.path} variant="primary">
              {resumed ? `Resume ${activityName}` : action.kind === "due_reviews" ? "Review due items" : "Continue learning"}
              <ArrowRight size={16} />
            </LinkButton>
            {action.topic_id && <LinkButton to={`/topics/${action.topic_id}`} variant="secondary">View topic</LinkButton>}
          </div>
        </> : <>
          <h3 className="task-title">Explore a topic</h3>
          <p>There are no published topics available yet.</p>
          <LinkButton to="/library" variant="secondary">Browse library <ArrowRight size={16} /></LinkButton>
        </>}
      </Card>
    </div>
    <aside className="dashboard-side">
      <Card className="dashboard-review">
        <div className="dashboard-card-heading"><h2>Review queue</h2>
          {d.due_count > 0 && <span className="review-count-badge">{d.due_count}</span>}</div>
        <p>{d.due_count} items due now</p>
        <LinkButton to="/review">{d.due_count ? "Open review queue" : "View review queue"} <ArrowRight size={16} /></LinkButton>
      </Card>
      <section className="dashboard-section"><div className="dashboard-section-heading"><h2>Latest topics</h2>
        <Link className="text-link" to="/library">Library <ArrowRight size={14} /></Link></div>
        <TopicList topics={d.latest_topics} />
      </section>
      <Card>
        <div className="dashboard-card-heading"><h2>Progress summary</h2><Link className="text-link" to="/progress">Details</Link></div>
        <ProgressStrip label="Topics completed" value={d.summary.topics_completed} total={d.summary.topics_available} />
        <small>{d.summary.topics_started} of {d.summary.topics_available} topics started</small>
      </Card>
    </aside>
  </div>;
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
    try {
      await progressAdapter.act(item.id, action);
      window.dispatchEvent(new Event("lyceumx:review-queue-updated"));
      report.refresh(); options.refresh();
    }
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
        {items.length ? <Card className="list-card review-list">{items.map(i => <div className="list-row review-row" key={i.id}>
          <div className="review-subject">
            <h3>{i.title}</h3>
            <p>{i.label}</p>
            <small>{i.concept} · {i.reason.replaceAll("_", " ")}</small>
          </div>
          <div className="review-meta">
            <small><span className="review-meta-label">Due</span> {formatDate(i.due_at)}</small>
            <small><span className="review-meta-label">Last attempted</span> {i.last_attempted_at ? formatDate(i.last_attempted_at) : "Not yet"}</small>
          </div>
          <div className="review-actions">
            <LinkButton variant="secondary" to={`/review/${i.id}`}>Open review</LinkButton>
            <Button disabled={busy} onClick={() => void act(i, "mark_reviewed")}>Mark reviewed</Button>
            <Button variant="ghost" disabled={busy} onClick={() => void act(i, "snooze")}>Snooze 3 days</Button>
            <Button variant="ghost" disabled={busy} onClick={() => void act(i, "dismiss")}>Dismiss</Button>
          </div>
        </div>)}</Card> : <AsyncState title={title === "Due now" ? "Nothing due" : "No upcoming items"} />}
      </section>)}
  </>;
}
export function LiveReviewItemPage() {
  const { itemId } = useParams();
  const load = useCallback(() => progressAdapter.reviewItem(itemId ?? ""), [itemId]);
  const report = useReport(load);
  const [selected, setSelected] = useState<number | null>(null);
  const [retried, setRetried] = useState<Awaited<ReturnType<typeof progressAdapter.reviewRetry>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const d = report.data;
  if (!itemId) return <AsyncState title="Review item unavailable" />;
  if (!d) return <ReportState {...report} retry={report.refresh} />;
  const { item, topic, question, challenge, previous_answer, previous_submission } = d;
  const act = async (action: "mark_reviewed" | "snooze" | "dismiss") => {
    setBusy(true); setError(""); setNotice("");
    try {
      await progressAdapter.act(item.id, action);
      window.dispatchEvent(new Event("lyceumx:review-queue-updated"));
      setNotice(action === "mark_reviewed" ? "Marked reviewed; the next review is scheduled."
        : action === "snooze" ? "Snoozed for 3 days." : "Dismissed from the queue.");
      report.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update review."); }
    finally { setBusy(false); }
  };
  const retry = async () => {
    if (selected === null) return;
    setBusy(true); setError("");
    try {
      setRetried(await progressAdapter.reviewRetry(item.id, selected));
      window.dispatchEvent(new Event("lyceumx:review-queue-updated"));
      report.refresh();
    }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to check this answer."); }
    finally { setBusy(false); }
  };
  const previous = previous_answer &&
    (Array.isArray(previous_answer.selected_option)
      ? previous_answer.selected_option.map(i => String.fromCharCode(65 + i)).join(", ")
      : previous_answer.selected_option === null ? "Unanswered" : String.fromCharCode(65 + previous_answer.selected_option));
  return <>
    <PageTitle title={topic.title}
      detail={`Review · ${item.reason.replaceAll("_", " ")} · Due ${formatDate(item.due_at)} · Stage ${item.review_stage}`} />
    <div className="row wrap">
      <LinkButton to="/review" variant="ghost">Back to review queue</LinkButton>
      <LinkButton to={`/topics/${topic.topic_id}`} variant="secondary">Open topic</LinkButton>
    </div>
    {!d.release_published && <p className="notice">
      This release was replaced by a newer version. Retries are closed here; the current topic still has the concept.
    </p>}
    {question && <Card>
      <small>{question.concept_tag} · {question.difficulty}</small>
      <h2>{question.question}</h2>
      {question.code_snippet && <pre className="code-block"><code>{question.code_snippet}</code></pre>}
      <div className="stack">{question.options.map((option, i) =>
        <label className="answer" key={i}>
          <input type={question.question_type === "multiple_select" ? "checkbox" : "radio"}
            name="review-answer" checked={selected === i} disabled={busy || !!retried}
            onChange={() => setSelected(i)} />
          <span>{String.fromCharCode(65 + i)}. {option}</span>
        </label>)}</div>
      {previous_answer && <p className="muted">
        Previous answer: {previous} · {previous_answer.correct ? "correct" : "incorrect"} ·
        confidence {previous_answer.confidence ?? "not given"}
      </p>}
      {!retried ? <Button disabled={busy || selected === null || !d.release_published} onClick={() => void retry()}>
        {busy ? "Checking…" : "Retry this question"}
      </Button> : <div className={`notice ${retried.correct ? "notice-success" : "notice-error"}`}>
        <strong>{retried.correct ? "Correct" : "Incorrect"}</strong>
        <p>{retried.explanation}</p>
        {retried.misconception && <p>{retried.misconception}</p>}
        <p><small>Next review {formatDate(retried.review.due_at)} · stage {retried.review.review_stage}</small></p>
        <Button variant="secondary" onClick={() => { setRetried(null); setSelected(null); }}>Retry again</Button>
      </div>}
    </Card>}
    {challenge && <Card>
      <h2>{challenge.title}</h2>
      <p>{challenge.description}</p>
      <pre className="code-block"><code>{challenge.starter_code}</code></pre>
      {previous_submission && <p className="muted">
        Last submission: {(previous_submission.outcome ?? previous_submission.state).replaceAll("_", " ")} · {formatDate(previous_submission.created_at)}
      </p>}
      {d.release_published
        ? <LinkButton to={`/learn/${topic.course_slug}/${topic.topic_slug}/debug?challenge=${challenge.id}`} variant="secondary">
            Open this challenge in the debugging lab
          </LinkButton>
        : <p className="muted">The debugging lab for this release is no longer published.</p>}
    </Card>}
    <Card>
      <h3>Schedule</h3>
      <div className="row wrap">
        <Button variant="secondary" disabled={busy} onClick={() => void act("mark_reviewed")}>
          Mark reviewed without retrying
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void act("snooze")}>Snooze 3 days</Button>
        <Button variant="ghost" disabled={busy} onClick={() => void act("dismiss")}>Dismiss</Button>
      </div>
      <p className="muted">Self-marking only moves the schedule forward. It does not record a correct answer.</p>
      {notice && <p className="notice notice-success" role="status">{notice}</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
    </Card>
  </>;
}
export function LiveProgressPage() {
  const [course, setCourse] = useState("");
  const [range, setRange] = useState("all");
  const report = useReport(useCallback(() => progressAdapter.progress(course, since(range)), [course, range]));
  const d = report.data;
  // Tolerate an older backend that does not return the newest evidence fields yet.
  const quiz = d?.quiz ?? { attempts: 0, correct: 0, questions_answered: 0 };
  return <>
    <PageTitle title="Your progress" detail="Activity completion and the evidence behind it." />
    <Card className="filters"><FormField label="Course"><select value={course} onChange={e => setCourse(e.target.value)}>
      <option value="">All courses</option>{d?.course_options.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
    </select></FormField><RangeField value={range} onChange={setRange} /></Card>
    <ReportState {...report} retry={report.refresh} />
    {d && <>
      <section className="section">
        <h2>Activity completion</h2>
        <p className="muted">A submitted quiz, a read case or a finished lab counts as completion. It does not by itself show that a concept is understood.</p>
        <div className="grid metrics-grid">{[
          ["Topics started", d.topics_started], ["Topics completed", d.topics_completed],
          ["Quiz attempts submitted", d.quiz_attempts], ["Case studies read", d.case_studies_read],
        ].map(([label, n]) => <Card className="metric-card" key={label}><h3>{label}</h3><strong className="stat">{n}</strong></Card>)}</div>
      </section>
      <section className="section">
        <h2>Evidence of understanding</h2>
        <p className="muted">Counts from graded work, not mastery percentages. Fewer than five graded answers is too little evidence to draw a conclusion.</p>
        <div className="grid metrics-grid">
          <Card><h3>Quiz answers correct</h3><strong className="stat">{quiz.correct}/{quiz.questions_answered}</strong>
            <small>Across {quiz.attempts} submitted attempts</small></Card>
          <Card><h3>Independent debug solves</h3><strong className="stat">{d.independent_debug_solves}</strong>
            <small>Passed without hints or a revealed solution</small></Card>
          <Card><h3>Assisted debug solves</h3><strong className="stat">{d.assisted_debug_solves}</strong>
            <small>Passed after using hints</small></Card>
          <Card><h3>Solutions reviewed</h3><strong className="stat">{d.solutions_reviewed ?? 0}</strong>
            <small>Reference solution revealed; not counted as a solve</small></Card>
        </div>
      </section>
      <section className="section"><h2>Current course completion</h2><Card>{d.courses.length ? d.courses.map(c =>
        <div className="stack" key={c.id}><h3>{c.title}</h3>
          <ProgressStrip label="Topics completed" value={c.completed} total={c.topics} />
          <small>{c.started} topics started</small></div>) : <p>No published courses.</p>}</Card></section>
      <section className="section"><h2>Concept accuracy</h2><Card>{d.concepts.length ? d.concepts.map(c =>
        <p key={c.concept}>{c.concept} · {c.correct}/{c.n} correct{c.n < 5 ? " · too little evidence" : ""}</p>)
        : <div className="stack"><p>No graded answers in this range (n = 0).</p>
            <LinkButton to="/library" variant="secondary">Start a short practice session</LinkButton></div>}</Card></section>
      <section className="section"><h2>Recent activity</h2><Card className="list-card">{d.history.length ? d.history.map(h =>
        <div key={h.id} className="list-row"><Link className="text-link" to={`/learn/${h.course_slug}/${h.topic_slug}/${h.type}`}>{h.title}</Link>
          <p>{h.type} · {h.correct !== null ? `${h.correct}/${h.total}` : h.outcome?.replaceAll("_", " ")} · {formatDate(h.at)}</p>
        </div>) : <div className="stack"><p>No activity in this range.</p>
          <LinkButton to="/library" variant="secondary">Browse topics</LinkButton></div>}</Card></section>
    </>}
  </>;
}
function RateCard({ title, value, n, insufficient }: {
  title: string; value: number; n: number; insufficient: boolean;
}) {
  return <Card className="metric-card">
    <h3>{title}</h3>
    <strong className={insufficient || !n ? "metric-empty" : "stat"}>
      {insufficient || !n ? "Insufficient data" : `${Math.round(value * 100 / n)}%`}
    </strong>
    <small>{value} / {n} observations</small>
  </Card>;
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
      <div className="grid metrics-grid"><Card className="metric-card"><h3>Submitted quiz attempts</h3><strong className="stat">{d.quiz_attempts}</strong></Card>
        <RateCard title="Quiz accuracy" value={d.quiz.correct} n={d.quiz.n} insufficient={d.quiz.insufficient_data} />
        <RateCard title="Independent debug pass rate" value={d.debug.independent} n={d.debug.n} insufficient={d.debug.insufficient_data} />
        <RateCard title="Hint usage rate" value={d.debug.hints} n={d.debug.n} insufficient={d.debug.insufficient_data} /></div>
      <section className="section"><h2>Most missed concepts</h2><Card>{d.concepts.length ? d.concepts.map(c =>
        <div className="report-row" key={c.concept}><strong>{c.concept}</strong><small>{c.insufficient_data ? "Insufficient data" : `${c.missed} missed`} · n = {c.n}</small></div>) : <p>Insufficient data</p>}</Card></section>
      <section className="section"><h2>Debugging challenge outcomes</h2><Card>{d.challenges.length ? d.challenges.map(c =>
        <div className="report-row" key={c.challenge_id}><strong>{c.title}</strong><small>{c.insufficient_data ? "Insufficient data" :
          `${c.independent} independent, ${c.assisted} assisted, ${c.other} other`} · n = {c.n}</small></div>) : <p>Insufficient data</p>}</Card></section>
    </>}
  </>;
}
