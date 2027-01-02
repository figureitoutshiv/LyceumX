import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, ChevronDown } from "lucide-react";
import { LiveOverview } from "./Overview";
import { AccuracyBars, ProgressDonut, QuizScoreChart } from "./ProgressCharts";
import { PracticeFocus, ProgressActivity, ProgressMetrics } from "./ProgressDashboardPanels";
import { AsyncState, Button, Card, FormField, LinkButton, PageTitle, ProgressStrip, formatDate } from "../../components/ui";
import { progressAdapter, type LearningInsights, type MasterySummaryData, type ModuleProgress, type ReviewRow, type TopicSummary } from "../../services/api/progressAdapter";
import { ZoneBadge } from "./MasteryPrimitives";
import "./mastery.css";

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
function TopicList({
  topics,
  masteryTopics,
}: {
  topics: TopicSummary[];
  masteryTopics?: MasterySummaryData["topics"];
}) {
  const byId = new Map((masteryTopics ?? []).map((item) => [item.topic_id, item]));
  return <Card className="list-card">{topics.length ? topics.map(t => {
    const mastery = byId.get(t.topic_id);
    return <div className="topic-row" key={t.topic_id}>
      <div>
        <Link to={topicPath(t)} className="text-link"><h3>{t.title}</h3></Link>
        <small>{t.course_title}</small>
        <div className="row wrap tags"><span>{countLabel(t.quiz_count, "quiz")}</span>
          <span>{countLabel(t.debug_count, "debugging challenge")}</span>
          <span>{countLabel(t.industry_count, "case study")}</span></div>
        {mastery && (
          <div className={`mastery-dash-progress zone-${mastery.zone}`}>
            <span
              className="mastery-dash-track"
              role="progressbar"
              aria-label={`${t.title} progress: ${mastery.percentage}%`}
              aria-valuenow={mastery.percentage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span className="mastery-dash-fill" style={{ width: `${Math.min(100, Math.max(0, mastery.percentage))}%` }} />
            </span>
            <span className="mastery-dash-pct">{mastery.percentage}%</span>
            {mastery.is_done && <ZoneBadge zone="green" isDone hasPendingConfig={mastery.has_pending_config} compact />}
            <Link
              className="text-link"
              style={{ fontSize: 12 }}
              to={`/progress/courses/${mastery.course_id}/modules/${mastery.module_id}/topics/${mastery.topic_id}`}
            >
              Breakdown
            </Link>
          </div>
        )}
      </div>
      <Link to={topicPath(t)} aria-label={`Open ${t.title}`} className="trailing"><ArrowRight size={18} /></Link>
    </div>;
  }) : <p className="muted padded">No published topics yet.</p>}</Card>;
}
function countLabel(count: number, singular: string) {
  const plural = singular === "case study" ? "case studies" : `${singular}s`;
  return `${count} ${count === 1 ? singular : plural}`;
}
function useOptionalMasterySummary() {
  const [summary, setSummary] = useState<MasterySummaryData | null>(null);
  useEffect(() => {
    let active = true;
    void progressAdapter.masterySummary().then(
      (data) => { if (active) setSummary(data); },
      () => { if (active) setSummary(null); },
    );
    return () => { active = false; };
  }, []);
  return summary;
}
export function LiveDashboard() {
  const mastery = useOptionalMasterySummary();
  const avg = mastery?.topics.length
    ? Math.round(mastery.topics.reduce((sum, t) => sum + t.percentage, 0) / mastery.topics.length)
    : null;
  return <LiveOverview masteryAverage={avg} renderTopics={topics => <TopicList topics={topics} masteryTopics={mastery?.topics} />} />;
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
        <div className="row wrap">
          <Button variant="secondary" onClick={() => { setRetried(null); setSelected(null); }}>Retry again</Button>
          <LinkButton to="/dashboard" variant="secondary">Back to Overview</LinkButton>
        </div>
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
  const [range, setRange] = useState("all");
  const report = useReport(useCallback(() => progressAdapter.progress("", since(range)), [range]));
  const learning = useReport(useCallback(() => progressAdapter.learningInsights("", since(range)), [range]));
  const mastery = useOptionalMasterySummary();
  const d = report.data;
  const quiz = d?.quiz ?? { attempts: 0, correct: 0, questions_answered: 0 };
  const courseMasteryMap = new Map((mastery?.courses ?? []).map((item) => [item.course_id, item]));
  return <div className="progress-dashboard">
    <div className="progress-dashboard-header">
      <PageTitle title="Your progress" detail="A clearer picture of what you’ve practiced and what to learn next." />
      <div className="progress-dashboard-filters">
        <RangeField value={range} onChange={setRange} />
      </div>
    </div>
    <ReportState {...report} retry={report.refresh} />
    {d && <>
      <section className="progress-dashboard-section" aria-label="Your enrolled courses">
        <div className="progress-section-heading"><h2>Your enrolled courses</h2><small>{d.courses.length} enrolled</small></div>
        {d.courses.length ? <div className="grid two">{d.courses.map(c => {
          const cm = courseMasteryMap.get(c.id);
          return <Card key={c.id} className={`progress-course-card${cm ? ` zone-${cm.zone}` : ""}`}>
            <div className="row between wrap">
              <h3>{c.title}</h3>
              {cm && <ZoneBadge zone={cm.zone} hasPendingConfig={cm.has_pending_config} compact />}
            </div>
            {cm ? <>
              <strong className="progress-course-score">{cm.score.toFixed(1)} / 100 · {cm.percentage}%</strong>
              <div className="mastery-bar-track mastery-bar-track-lg" role="progressbar" aria-label={`${c.title}: ${cm.percentage}%`} aria-valuenow={cm.percentage} aria-valuemin={0} aria-valuemax={100}>
                <div className="mastery-bar-fill" style={{ width: `${Math.min(100, Math.max(0, cm.percentage))}%` }} />
              </div>
              <p className="muted">{cm.topics_done} / {cm.topics_total} topics DONE · {c.started} started</p>
            </> : <>
              <strong className="progress-course-score">{c.completed} / {c.topics} topics completed</strong>
              <ProgressStrip label="Topics completed" value={c.completed} total={c.topics} />
              <p className="muted">{c.started} started · {c.completed} completed</p>
            </>}
            <LinkButton to={`/progress/courses/${c.id}`}>Dive deep analysis <ArrowRight size={16} /></LinkButton>
          </Card>;
        })}</div> : <Card><p>No enrolled courses yet.</p><LinkButton to="/explore">Explore courses</LinkButton></Card>}
      </section>
      <details className="mastery-checklist-disclosure progress-overall-evidence">
        <summary>Detailed activity &amp; evidence</summary>
        <div className="progress-overall-evidence-content">
      <ProgressMetrics data={d} />
      <div className="progress-dashboard-main">
        <QuizScoreChart attempts={d.history.filter(h => h.type === "quiz" && h.correct !== null && h.total !== null)
          .map(h => ({ id: h.id, title: h.title, at: h.at, correct: h.correct!, total: h.total! }))} />
        <ProgressDonut title="Course completion" detail="Current published topics · all time" unit="topics" slices={[
          { label: "Completed", value: d.courses.reduce((sum, c) => sum + c.completed, 0), color: "var(--accent)" },
          { label: "In progress", value: d.courses.reduce((sum, c) => sum + Math.max(0, c.started - c.completed), 0), color: "var(--pending)" },
          { label: "Not started", value: d.courses.reduce((sum, c) => sum + Math.max(0, c.topics - c.started), 0), color: "var(--secondary-text)" },
        ]}>
          <details className="progress-history-disclosure">
            <summary>View course breakdown ({d.courses.length})</summary>
            <div className="progress-course-breakdown">{d.courses.length ? d.courses.map(c =>
              <div className="stack" key={c.id}><strong>{c.title}</strong>
                <ProgressStrip label="Topics completed" value={c.completed} total={c.topics} />
                <small>{c.started} topics started</small>
              </div>) : <p>No published courses.</p>}</div>
          </details>
          <p className="progress-panel-note">Completion records finished activities. Understanding grows through practice and review.</p>
        </ProgressDonut>
        <PracticeFocus concepts={d.concepts} />
        <ProgressActivity history={d.history} />
      </div>
      <section className="progress-dashboard-section" aria-label="Learning outcomes">
        <div className="progress-section-heading"><h2>Learning outcomes</h2><small>Within your selected date range</small></div>
        <div className="progress-chart-grid">
          <ProgressDonut title="Quiz answer outcomes" detail={"Across " + quiz.attempts + " submitted attempts"} unit="answers" slices={[
            { label: "Correct", value: quiz.correct, color: "var(--accent)" },
            { label: "Incorrect / unanswered", value: Math.max(0, quiz.questions_answered - quiz.correct), color: "var(--pending)" },
          ]} />
          <ProgressDonut title="Debugging solves" detail="Independent solves use no hints" unit="solves" slices={[
            { label: "Independent solves", value: d.independent_debug_solves, color: "var(--accent)" },
            { label: "Solved with hints", value: d.assisted_debug_solves, color: "var(--pending)" },
          ]}>
            <p className="progress-panel-note">{d.solutions_reviewed ?? 0} solutions reviewed separately, excluded from this chart.</p>
          </ProgressDonut>
        </div>
      </section>
      <section className="progress-dashboard-section" aria-label="Learning insights">
        <div className="progress-section-heading"><h2>Learning insights</h2><small>Evidence from answers and retries</small></div>
        {learning.loading && <AsyncState kind="loading" title="Loading learning signals" />}
        {learning.error && <AsyncState kind="error" title="Learning signals unavailable" detail={learning.error} retry={learning.refresh} />}
        {learning.data && <LearningSignals data={learning.data} />}
        <Card>
          <AccuracyBars rows={d.concepts} sortable collapsible />
          {!d.concepts.length && <LinkButton to="/library" variant="secondary">Start a short practice session</LinkButton>}
        </Card>
      </section>
        </div>
      </details>
    </>}
  </div>;
}
function wilson95(correct: number, n: number): [number, number] | null {
  if (!n) return null;
  const z = 1.96;
  const p = correct / n;
  const divisor = 1 + z * z / n;
  const center = (p + z * z / (2 * n)) / divisor;
  const margin = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n) / divisor;
  return [Math.max(0, Math.floor((center - margin) * 100)), Math.min(100, Math.ceil((center + margin) * 100))];
}
function ModuleCard({ courseId, module }: { courseId: string; module: ModuleProgress }) {
  return <Card className="progress-course-card">
    <h3>{module.title}</h3>
    <strong className="progress-course-score">{module.completed} / {module.topics} topics completed</strong>
    <ProgressStrip label="Topics completed" value={module.completed} total={module.topics} />
    <p className="muted">{module.quiz_attempts} quiz attempts · {module.quiz_correct} / {module.quiz_questions} answers correct · {module.debug_passes} debugging passes</p>
    <LinkButton to={`/progress/courses/${courseId}/modules/${module.module_id}`}>
      Dive deeper <ArrowRight size={16} />
    </LinkButton>
  </Card>;
}
export function LiveCourseProgress() {
  const { courseId = "" } = useParams();
  const report = useReport(useCallback(() => progressAdapter.progress(courseId, null), [courseId]));
  const modules = useReport(useCallback(() => progressAdapter.modules(courseId), [courseId]));
  const course = report.data?.courses.find(c => c.id === courseId);
  return <div className="progress-dashboard">
    <Link className="text-link" to="/progress">← Overall progress</Link>
    <PageTitle title={course?.title ?? "Course analysis"} detail="Your learning activity across this enrolled course." />
    <ReportState {...report} retry={report.refresh} /><ReportState {...modules} retry={modules.refresh} />
    {report.data && course && <><ProgressStrip label="Topics completed" value={course.completed} total={course.topics} />
      <ProgressMetrics data={report.data} />
      <Card><AccuracyBars rows={report.data.concepts} sortable collapsible /></Card>
      <ProgressActivity history={report.data.history} /></>}
    {modules.data && <section className="progress-dashboard-section"><div className="progress-section-heading"><h2>Modules</h2><small>{modules.data.length} published</small></div>
      <div className="grid two">{modules.data.map(module => <ModuleCard key={module.module_id} courseId={courseId} module={module} />)}</div>
    </section>}
  </div>;
}
export function LiveModuleProgress() {
  const { courseId = "", moduleId = "" } = useParams();
  const report = useReport(useCallback(() => progressAdapter.modules(courseId), [courseId]));
  const module = report.data?.find(item => item.module_id === moduleId);
  return <div className="progress-dashboard">
    <Link className="text-link" to={`/progress/courses/${courseId}`}>← Course analysis</Link>
    <PageTitle title={module?.title ?? "Module analysis"} detail="Topic-by-topic learning activity in this module." />
    <ReportState {...report} retry={report.refresh} />
    {report.data && !module && <AsyncState title="Module unavailable" detail="This module is not part of your enrolled course." />}
    {module && <><div className="grid three">
      <Card><h3>Topics completed</h3><strong className="stat">{module.completed} / {module.topics}</strong></Card>
      <Card><h3>Quiz answers</h3><strong className="stat">{module.quiz_correct} / {module.quiz_questions}</strong></Card>
      <Card><h3>Debugging passes</h3><strong className="stat">{module.debug_passes}</strong></Card>
    </div><section className="progress-dashboard-section"><h2>Topics</h2>
      {module.topic_details.map(topic => <Card key={topic.topic_id}>
        <div className="row between wrap"><h3>{topic.title}</h3><small>{topic.completed ? "Completed" : topic.started ? "Started" : "Not started"}</small></div>
        <p className="muted">{topic.quiz_attempts} quiz attempts · {topic.quiz_correct} / {topic.quiz_questions} answers correct · {topic.debug_passes} debugging passes</p>
        <Link className="text-link" to={`/topics/${topic.topic_id}`}>Open topic <ArrowRight size={16} /></Link>
      </Card>)}
    </section></>}
  </div>;
}
function LearningSignals({ data }: { data: LearningInsights }) {
  const interval = wilson95(data.first_try.correct, data.first_try.n);
  const recoveredN = data.retry.questions_retried;
  const recoveryPercent = recoveredN ? Math.round(data.retry.recovered * 100 / recoveredN) : null;
  const recoveryInterval = wilson95(data.retry.recovered, recoveredN);
  return <div className="stack learning-signals">
    <div className="grid metrics-grid">
      <Card className="metric-card"><h3>First-try accuracy</h3>
        <strong className={data.first_try.n < 5 ? "metric-empty" : "stat"}>
          {data.first_try.n < 5 ? "Building evidence" : `${Math.round(data.first_try.correct * 100 / data.first_try.n)}%`}
        </strong>
        <small>{data.first_try.correct} / {data.first_try.n} graded answers{interval
          ? ` · 95% Wilson interval ${interval[0]}–${interval[1]}%` : " · no graded answers yet"}</small>
      </Card>
      <Card className="metric-card"><h3>Recovered after retry</h3>
        <strong className={recoveredN < 5 ? "metric-empty" : "stat"}>
          {recoveredN < 5 ? "Building evidence" : `${recoveryPercent}%`}
        </strong>
        <small>{data.retry.recovered} / {recoveredN} initially incorrect questions later answered correctly{recoveryInterval
          ? ` · 95% Wilson interval ${recoveryInterval[0]}–${recoveryInterval[1]}%` : ""}</small>
      </Card>
      <Card className="metric-card"><h3>Retry attempts</h3>
        <strong className="stat">{data.retry.attempts}</strong>
        <small>Across {recoveredN} questions retried</small>
      </Card>
    </div>
    <Card>
      <h3>Confidence calibration</h3>
      <p className="muted">Compare how often each confidence level was correct. Small samples are too uncertain to interpret.</p>
      {data.confidence.length ? <AccuracyBars rows={data.confidence.map(item => ({
        concept: `${item.level[0].toUpperCase() + item.level.slice(1)} confidence`, correct: item.correct, n: item.n,
      }))} /> : <small>No confidence ratings recorded in this range.</small>}
    </Card>
    {!!data.concepts.length && <Card>
      <details className="progress-concepts-disclosure">
        <summary>
          <h3>Concepts practiced <small>({data.concepts.length})</small></h3>
          <span className="progress-concepts-toggle">
            <span className="progress-concepts-expand">Expand</span>
            <span className="progress-concepts-collapse">Collapse</span>
            <ChevronDown size={16} aria-hidden="true" />
          </span>
        </summary>
      <div className="confidence-evidence">
        {data.concepts.map(item => <div className="report-row" key={item.concept}>
          <strong>{item.concept}</strong>
          <small>{item.correct} / {item.n} first tries correct · {item.recovered} / {item.questions_retried} recovered after retry
            {item.n < 5 || item.questions_retried < 5 ? " · limited evidence" : ""}</small>
        </div>)}
      </div>
      </details>
    </Card>}
  </div>;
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
