import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, BookOpen, ClipboardList, Code2 } from "lucide-react";
import { useMock } from "../../app/MockStateContext";
import {
  AsyncState,
  Button,
  Card,
  FormField,
  LinkButton,
  PageTitle,
  ProgressStrip,
  TopicCard,
  formatDate,
} from "../../components/ui";
import type { Answer, MockState, ReviewItem } from "../../types";
import {
  answerOptions,
  attemptQuestions,
  chooseAnswer,
  createMockQuizAttempt,
  isCorrect,
  visibleAttempts,
} from "../../services/api";

import { preferredTimezone, usePreferences } from "../../lib/preferences";
import { Overview, useOverviewRefresh } from "./Overview";
import { AccuracyBars, ProgressDonut, QuizScoreChart } from "./ProgressCharts";
import { mockNextTask, mockStudyCalendar } from "./mockOverview";
import type { StudyTask } from "../../services/api/progressAdapter";
import { enrollmentAdapter } from "../../services/api/enrollmentAdapter";
import { getMockMasterySummary } from "./mockMastery";
import { ZoneBadge } from "./MasteryPrimitives";
import "./mastery.css";

function metrics(state: MockState, course = "") {
  const topics = state.topics.filter(
    (t) => t.status === "published" && (!course || t.courseId === course),
  );
  const eligible = topics.map((t) => t.id);
  const finished = topics.filter(
    (t) =>
      (!t.quizCount ||
        visibleAttempts(state).some(
          (a) => a.topicId === t.id && a.completed,
        )) &&
      (!t.debugCount ||
        state.live[t.id]?.challenges.every(
          (c) =>
            state.debug[t.id]?.[c.id]?.submitted &&
            state.debug[t.id]?.[c.id]?.passed === c.tests.length,
        )) &&
      (!t.caseMinutes || state.read.includes(t.id)),
  );
  const challenges = topics.flatMap((t) =>
    (state.live[t.id]?.challenges ?? []).map((c) => ({ topicId: t.id, ...c })),
  );
  return {
    topics: topics.length,
    finished: finished.length,
    challenges: challenges.length,
    solved: challenges.filter(
      (c) =>
        state.debug[c.topicId]?.[c.id]?.submitted &&
        state.debug[c.topicId]?.[c.id]?.passed === c.tests.length,
    ).length,
    cases: topics.filter((t) => t.caseMinutes).length,
    read: state.read.filter((id) => eligible.includes(id)).length,
  };
}
function Metrics({ state, course }: { state: MockState; course?: string }) {
  const m = metrics(state, course);
  return (
    <div className="grid three">
      {[
        [BookOpen, "Topics", m.finished, m.topics],
        [Code2, "Challenges", m.solved, m.challenges],
        [ClipboardList, "Case studies", m.read, m.cases],
      ].map(([Icon, label, value, total]) => {
        const Component = Icon as typeof BookOpen;
        return (
          <Card key={label as string}>
            <Component />
            <h3>{label as string}</h3>
            <strong className="stat">
              {value as number} / {total as number}
            </strong>
            <ProgressStrip value={value as number} total={total as number} />
          </Card>
        );
      })}
    </div>
  );
}
export function Dashboard() {
  const { state, commit } = useMock();
  const navigate = useNavigate();
  usePreferences();
  const [, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const calendar = mockStudyCalendar(state, new Date(), preferredTimezone());
  useOverviewRefresh(calendar.next_midnight, refresh);

  const topics = state.topics.filter(topic => topic.status === "published"
    && state.courses.some(course => course.id === topic.courseId && course.status === "published"));
  const topicIds = new Set(topics.map(topic => topic.id));
  const due = state.review.filter(item => topicIds.has(item.topicId) && item.due <= calendar.study_date);
  const started = new Set([...visibleAttempts(state).map(attempt => attempt.topicId), ...state.read, ...Object.keys(state.debug)]);
  const summary = {
    topics_available: topics.length,
    topics_started: topics.filter(topic => started.has(topic.id)).length,
    topics_completed: metrics({ ...state, topics }).finished,
  };

  async function startTask(task: StudyTask) {
    if (task.path) {
      navigate(task.path);
      return;
    }
    const topic = topics.find(item => item.id === task.topic_id);
    if (!topic) throw new Error("This topic is unavailable.");
    const active = visibleAttempts(state).find(attempt => attempt.topicId === topic.id && !attempt.completed
      && (!attempt.releaseVersion || attempt.releaseVersion === topic.version));
    const attempt = active ?? createMockQuizAttempt(state, topic, 5, "practice", false);
    if (!attempt.questionIds.length) throw new Error("This quiz has no available questions.");
    if (!active && !await commit(current => ({ ...current, attempts: [attempt, ...current.attempts] }))) {
      throw new Error("Couldn’t start Quick Practice. Try again.");
    }
    navigate(`/topics/${topic.id}/quiz/run/${attempt.id}`);
  }

  const mastery = getMockMasterySummary(state);
  const masteryByTopic = new Map(mastery.topics.map((item) => [item.topic_id, item]));
  const masteryAvg = mastery.topics.length
    ? Math.round(mastery.topics.reduce((sum, item) => sum + item.percentage, 0) / mastery.topics.length)
    : null;

  return <Overview calendar={calendar} name={state.user?.name ?? ""} task={mockNextTask(state, topics)}
    due={due.length} summary={summary} startTask={startTask} masteryAverage={masteryAvg}
    topics={<Card className="list-card">
      {topics.length ? [...topics].sort((a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id))
        .slice(0, 3).map(topic => {
          const item = masteryByTopic.get(topic.id);
          return <div key={topic.id}>
            <TopicCard topic={topic}
              context={state.courses.find(course => course.id === topic.courseId)?.title ?? ""} />
            {item && (
              <div className={`mastery-dash-progress zone-${item.zone}`} style={{ padding: "0 18px 12px" }}>
                <span className="mastery-dash-track" role="progressbar" aria-label={`${topic.title} progress: ${item.percentage}%`} aria-valuenow={item.percentage} aria-valuemin={0} aria-valuemax={100}>
                  <span className="mastery-dash-fill" style={{ width: `${Math.min(100, Math.max(0, item.percentage))}%` }} />
                </span>
                <span className="mastery-dash-pct">{item.percentage}% toward Done</span>
                {item.is_done && <ZoneBadge zone="green" isDone hasPendingConfig={item.has_pending_config} compact />}
                <Link className="text-link" style={{ fontSize: 12 }} to={`/progress/courses/${item.course_id}/modules/${item.module_id}/topics/${item.topic_id}`}>
                  Breakdown
                </Link>
              </div>
            )}
          </div>;
        })
        : <p className="muted padded">No published topics yet.</p>}
    </Card>} />;
}
export function ReviewQueue() {
  const { state, commit, busy } = useMock();
  const navigate = useNavigate();
  const [course, setCourse] = useState("");
  const [concept, setConcept] = useState("");
  const [activity, setActivity] = useState("");
  const [params] = useSearchParams();
  const [selected, setSelected] = useState<ReviewItem | null>(() =>
    state.review.find(item => item.id === params.get("item") && item.activity === "quiz") ?? null,
  );
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [feedback, setFeedback] = useState(false);
  const studyDate = mockStudyCalendar(state, new Date(), preferredTimezone()).study_date;
  const list = state.review.filter(
    (i) =>
      (!course ||
        state.topics.find((t) => t.id === i.topicId)?.courseId === course) &&
      (!concept || i.concept === concept) &&
      (!activity || i.activity === activity),
  );
  const due = list.filter((i) => i.due <= studyDate);
  const upcoming = list.filter((i) => i.due > studyDate);
  const change = async (item: ReviewItem, snooze: boolean) => {
    const date = new Date();
    date.setDate(date.getDate() + 3);
    return commit(
      (s) => ({
        ...s,
        review: snooze
          ? s.review.map((i) =>
              i.id === item.id
                ? { ...i, due: date.toISOString().slice(0, 10) }
                : i,
            )
          : s.review.filter((i) => i.id !== item.id),
      }),
      snooze ? "Snoozed for 3 days." : "Review item removed.",
    );
  };
  const question = selected
    ? (selected.question ??
      state.live[selected.topicId]?.questions.find(
        (q) => q.id === selected.itemId,
      ))
    : undefined;
  return (
    <>
      <PageTitle
        title="Review your mistakes"
        detail="Work through missed concepts and revisit challenging exercises at your own pace."
      />
      <Card className="filters">
        <FormField label="Course">
          <select value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="">All courses</option>
            {state.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Concept">
          <select value={concept} onChange={(e) => setConcept(e.target.value)}>
            <option value="">All concepts</option>
            {[...new Set(state.review.map((i) => i.concept))].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </FormField>
        <FormField label="Activity">
          <select
            value={activity}
            onChange={(e) => setActivity(e.target.value)}
          >
            <option value="">All activities</option>
            <option value="quiz">MCQ</option>
            <option value="debug">Debugging</option>
          </select>
        </FormField>
      </Card>
      {selected && question && (
        <Card>
          <h2>{question.stem}</h2>
          <div className="stack">
            {question.options.map((option, i) => (
              <label
                className={`answer ${answerOptions(answer).includes(i) ? "selected" : ""}`}
                key={i}
              >
                <input
                  type={Array.isArray(question.answer) ? "checkbox" : "radio"}
                  name="review-answer"
                  checked={answerOptions(answer).includes(i)}
                  onChange={() => {
                    setAnswer(chooseAnswer(question, answer, i));
                    setFeedback(false);
                  }}
                />
                {option}
              </label>
            ))}
          </div>
          {feedback && (
            <p className="notice">
              {isCorrect(question, answer) ? "Correct." : "Try again."}{" "}
              {question.explanation}
            </p>
          )}
          <div className="row wrap">
            <Button
              disabled={!answerOptions(answer).length || feedback || busy}
              onClick={async () => {
                const attemptedAt = new Date().toISOString();
                if (await commit(current => ({ ...current, reviewRetries: [...current.reviewRetries ?? [], attemptedAt] }))) {
                  setFeedback(true);
                }
              }}
            >
              Check answer
            </Button>
            {feedback && isCorrect(question, answer) && (
              <Button
                disabled={busy}
                onClick={async () => {
                  if (await change(selected, false)) setSelected(null);
                }}
              >
                Mark reviewed
              </Button>
            )}
            {feedback && <LinkButton to="/dashboard" variant="secondary">Back to Overview</LinkButton>}
            <Button variant="ghost" onClick={() => setSelected(null)}>
              Close
            </Button>
          </div>
        </Card>
      )}
      {[
        [`Due now (${due.length})`, due],
        [`Upcoming (${upcoming.length})`, upcoming],
      ].map(([title, items]) => (
        <section className="section" key={title as string}>
          <h2>{title as string}</h2>
          {(items as ReviewItem[]).length ? (
            <Card className="list-card review-list">
              {(items as ReviewItem[]).map((i) => (
                <div className="list-row review-row" key={i.id}>
                  <div className="review-subject">
                    <h3>{i.title}</h3>
                    <small>{i.concept}</small>
                  </div>
                  <div className="review-meta">
                    <small>
                      <span className="review-meta-label">Due</span>{" "}
                      {formatDate(i.due)}
                    </small>
                  </div>
                  <div className="review-actions">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        if (i.activity === "debug")
                          navigate(
                            `/topics/${i.topicId}/debug?challenge=${encodeURIComponent(i.itemId)}`,
                          );
                        else {
                          setSelected(i);
                          setAnswer(null);
                          setFeedback(false);
                        }
                      }}
                    >
                      Review
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void change(i, true)}
                    >
                      Snooze 3d
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void change(i, false)}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              ))}
            </Card>
          ) : (
            <AsyncState title="No items in this section" />
          )}
        </section>
      ))}
    </>
  );
}
export function ProgressPage() {
  const { state: sourceState } = useMock();
  const [enrolled, setEnrolled] = useState<string[]>([]);
  useEffect(() => { void enrollmentAdapter.list().then(setEnrolled); }, []);
  const state = { ...sourceState,
    courses: sourceState.courses.filter(c => enrolled.includes(c.id)),
    topics: sourceState.topics.filter(t => enrolled.includes(t.courseId)),
  };
  const [course, setCourse] = useState("");
  const [range, setRange] = useState("all");
  const attempts = visibleAttempts(state).filter(
    (a) =>
      a.completed &&
      state.topics.some(t => t.id === a.topicId) &&
      (!course ||
        state.topics.find((t) => t.id === a.topicId)?.courseId === course) &&
      (range === "all" ||
        Date.parse(a.completed) >= Date.now() - Number(range) * 86400000),
  );
  const conceptRows = attempts.flatMap((a) =>
    attemptQuestions(state, a).map((q) => ({
      concept: q.concept,
      correct: isCorrect(q, a.answers[q.id]),
    })),
  );
  return (
    <>
      <PageTitle
        title="Your progress"
        detail="Track concrete activity completion, assessment outcomes, and case studies read."
      />
      <Card className="filters">
        <FormField label="Course">
          <select value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="">All courses</option>
            {state.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Date range">
          <select value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="all">All time</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </select>
        </FormField>
      </Card>
      <section className="section">
        <h2>Your enrolled courses</h2>
        {state.courses.length ? (
          <div className="grid two">
            {getMockMasterySummary(sourceState, enrolled).courses.map((cm) => (
              <Card key={cm.course_id} className={`progress-course-card zone-${cm.zone}`}>
                <div className="row between wrap">
                  <h3>{cm.title}</h3>
                  <ZoneBadge zone={cm.zone} hasPendingConfig={cm.has_pending_config} compact />
                </div>
                <strong className="progress-course-score">{cm.score.toFixed(1)} / 100 · {cm.percentage}%</strong>
                <div className="mastery-bar-track mastery-bar-track-lg" role="progressbar" aria-label={`${cm.title}: ${cm.percentage}%`} aria-valuenow={cm.percentage} aria-valuemin={0} aria-valuemax={100}>
                  <div className="mastery-bar-fill" style={{ width: `${Math.min(100, Math.max(0, cm.percentage))}%` }} />
                </div>
                <p className="muted">{cm.topics_done} / {cm.topics_total} topics DONE</p>
                <LinkButton to={`/progress/courses/${cm.course_id}`}>
                  Dive deep analysis <ArrowRight size={16} />
                </LinkButton>
              </Card>
            ))}
          </div>
        ) : (
          <Card><p className="muted">No enrolled courses yet.</p><LinkButton to="/explore">Explore courses</LinkButton></Card>
        )}
      </section>
      <section className="section">
        <h2>Course progress</h2>
        <Metrics state={state} course={course} />
      </section>
      <Card>
        <AccuracyBars sortable collapsible rows={[...new Set(conceptRows.map(row => row.concept))].map(concept => ({
          concept, correct: conceptRows.filter(row => row.concept === concept && row.correct).length,
          n: conceptRows.filter(row => row.concept === concept).length,
        }))} />
      </Card>
      <div className="progress-chart-grid">
        <ProgressDonut title="Quiz answer outcomes" detail={`Across ${attempts.length} submitted attempts in this date range.`} unit="answers" slices={[
          { label: "Correct", value: conceptRows.filter(row => row.correct).length, color: "var(--accent)" },
          { label: "Incorrect / unanswered", value: conceptRows.filter(row => !row.correct).length, color: "var(--pending)" },
        ]} />
        <QuizScoreChart attempts={attempts.map(attempt => ({ id: attempt.id,
          title: state.topics.find(topic => topic.id === attempt.topicId)?.title ?? "Quiz",
          at: attempt.completed ?? attempt.started, correct: attempt.score ?? 0, total: attempt.questionIds.length,
        }))} />
      </div>
      <section className="section">
        <h2>Recent attempt history</h2>
        <Card className="table-card">
          <table>
            <thead>
              <tr>
                {["Activity", "Topic", "Outcome", "Date", "Action"].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {attempts.map((a) => (
                <tr key={a.id}>
                  <td>MCQ · {a.mode}</td>
                  <td>{state.topics.find((t) => t.id === a.topicId)?.title}</td>
                  <td>
                    {a.score}/{a.questionIds.length}
                  </td>
                  <td>{formatDate(a.completed ?? a.started)}</td>
                  <td>
                    <Link
                      to={`/topics/${a.topicId}/quiz/results/${a.id}`}
                      className="text-link"
                    >
                      Review
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!attempts.length && (
            <p className="padded muted">
              No completed attempts in this date range.
            </p>
          )}
        </Card>
      </section>
      <section className="section">
        <h2>Case studies read</h2>
        <Card className="list-card">
          {state.read
            .filter(
              (id) =>
                state.topics.some(t => t.id === id && (!course || t.courseId === course)),
            )
            .map((id) => (
              <div className="list-row" key={id}>
                <span>{state.live[id]?.caseStudy.title}</span>
                <Link to={`/topics/${id}/case`} className="text-link">
                  Reopen
                </Link>
              </div>
            ))}
          {!state.read.length && (
            <p className="padded muted">No case studies marked as read.</p>
          )}
        </Card>
      </section>
    </>
  );
}
