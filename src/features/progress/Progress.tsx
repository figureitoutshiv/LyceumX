import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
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
  StatusBadge,
  TopicCard,
  formatDate,
} from "../../components/ui";
import type { Answer, MockState, ReviewItem } from "../../types";
import {
  answerOptions,
  attemptQuestions,
  chooseAnswer,
  isCorrect,
  visibleAttempts,
} from "../../services/api";

const today = () => new Date().toISOString().slice(0, 10);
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
  const { state } = useMock();
  const active = visibleAttempts(state).find((a) => !a.completed);
  const topic = state.topics.find((t) => t.id === active?.topicId);
  const due = state.review.filter((i) => i.due <= today());
  return (
    <>
      <PageTitle
        title={`Good ${new Date().getHours() < 12 ? "morning" : "afternoon"}, ${state.user?.name.split(" ")[0] ?? "learner"}`}
        detail={
          active
            ? `Resume your saved ${topic?.title ?? "course"} quiz attempt or review ${due.length} missed questions.`
            : "Choose a topic or check your recent learning progress."
        }
      />
      {active && topic ? (
        <Card className="hero-card">
          <small>
            {state.courses.find((c) => c.id === topic.courseId)?.title} ›{" "}
            {topic.title}
          </small>
          <h1>
            {topic.title}:{" "}
            {attemptQuestions(state, active).find(
              (q) => q.id === active.questionIds[active.index],
            )?.concept ?? "MCQ assessment"}
          </h1>
          <p>
            Next up: Question {active.index + 1} of {active.questionIds.length}
          </p>
          <ProgressStrip
            value={Object.keys(active.answers).length}
            total={active.questionIds.length}
            label="Questions completed"
          />
          <p className="muted">Why this? You have an unfinished attempt.</p>
          <LinkButton
            to={`/topics/${topic.id}/quiz/run/${active.id}`}
            variant="secondary"
          >
            Resume attempt <ArrowRight size={17} />
          </LinkButton>
        </Card>
      ) : (
        <Card className="hero-card">
          <h2>Continue your learning</h2>
          <p>
            Explore a topic and choose the learning activity that fits your
            goals.
          </p>
          <p className="muted">
            Why this?{" "}
            {due.length
              ? `${due.length} review items are due now.`
              : "No unfinished work or due reviews."}
          </p>
          <LinkButton to="/library" variant="secondary">
            Browse library
          </LinkButton>
        </Card>
      )}
      <div className="grid dashboard-grid">
        <section className="section">
          <div className="row between">
            <h2>Latest topics</h2>
            <Link to="/library" className="text-link">
              Browse library
            </Link>
          </div>
          <Card className="list-card">
            {state.topics
              .filter((t) => t.status === "published")
              .sort((a, b) => b.updated.localeCompare(a.updated))
              .slice(0, 3)
              .map((t) => (
                <TopicCard
                  key={t.id}
                  topic={t}
                  context={
                    state.courses.find((c) => c.id === t.courseId)?.title ?? ""
                  }
                  status={active?.topicId === t.id ? "In progress" : undefined}
                />
              ))}
          </Card>
        </section>
        <section className="section">
          <h2>Recommended review</h2>
          <Card>
            <div className="row between">
              <h3>Recent mistakes</h3>
              <StatusBadge status={`${due.length} due`} tone="pending" />
            </div>
            {due.slice(0, 3).map((i) => (
              <p key={i.id} className="review-preview">
                {i.title}
                <br />
                <small>{i.concept}</small>
              </p>
            ))}
            <LinkButton to="/review" variant="secondary">
              Review {due.length} mistakes <ArrowRight size={16} />
            </LinkButton>
          </Card>
        </section>
      </div>
      <section className="section">
        <div className="row between">
          <h2>Progress summary</h2>
          <Link to="/progress" className="text-link">
            View progress
          </Link>
        </div>
        <Metrics state={state} />
      </section>
    </>
  );
}
export function ReviewQueue() {
  const { state, commit, busy } = useMock();
  const navigate = useNavigate();
  const [course, setCourse] = useState("");
  const [concept, setConcept] = useState("");
  const [activity, setActivity] = useState("");
  const [selected, setSelected] = useState<ReviewItem | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [feedback, setFeedback] = useState(false);
  const list = state.review.filter(
    (i) =>
      (!course ||
        state.topics.find((t) => t.id === i.topicId)?.courseId === course) &&
      (!concept || i.concept === concept) &&
      (!activity || i.activity === activity),
  );
  const due = list.filter((i) => i.due <= today());
  const upcoming = list.filter((i) => i.due > today());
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
              disabled={!answerOptions(answer).length}
              onClick={() => setFeedback(true)}
            >
              Check answer
            </Button>
            {feedback && isCorrect(question, answer) && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={async () => {
                  if (await change(selected, false)) setSelected(null);
                }}
              >
                Mark reviewed
              </Button>
            )}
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
  const { state } = useMock();
  const [course, setCourse] = useState("");
  const [range, setRange] = useState("all");
  const attempts = visibleAttempts(state).filter(
    (a) =>
      a.completed &&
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
        <h2>Course progress</h2>
        <Metrics state={state} course={course} />
      </section>
      <Card>
        <h2>Concept accuracy</h2>
        {conceptRows.length ? (
          [...new Set(conceptRows.map((r) => r.concept))].map((c) => (
            <ProgressStrip
              key={c}
              label={c}
              value={
                conceptRows.filter((r) => r.concept === c && r.correct).length
              }
              total={conceptRows.filter((r) => r.concept === c).length}
            />
          ))
        ) : (
          <p className="muted">Complete a quiz to see concept accuracy.</p>
        )}
      </Card>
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
                !course ||
                state.topics.find((t) => t.id === id)?.courseId === course,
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
