import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Flag,
  ClipboardList,
  Clock3,
} from "lucide-react";
import { useMock } from "../../app/MockStateContext";
import {
  AsyncState,
  Button,
  Card,
  Confirm,
  LinkButton,
  PageTitle,
  ProgressStrip,
  StatusBadge,
  formatDate,
} from "../../components/ui";
import { useTopic } from "../catalog/Catalog";
import type { QuizAttempt, QuizMode, ReviewItem } from "../../types";
import {
  answerOptions,
  attemptQuestions,
  chooseAnswer,
  displayAnswer,
  isCorrect,
  visibleAttempts,
} from "../../services/api";

export function QuizSetup() {
  const topic = useTopic();
  const { state, commit, busy } = useMock();
  const navigate = useNavigate();
  const [mode, setMode] = useState<QuizMode>("practice");
  const [length, setLength] = useState<"quick" | "topic" | "full">("quick");
  const [timed, setTimed] = useState(false);
  const [discard, setDiscard] = useState(false);
  if (!topic) return <AsyncState title="Assessment unavailable" />;
  const bank = state.live[topic.id]?.questions ?? [];
  const attempts = visibleAttempts(state).filter((a) => a.topicId === topic.id);
  const active = attempts.find((a) => !a.completed);
  const sessionSize =
    length === "quick" ? 5 : length === "topic" ? 10 : bank.length;
  const start = async () => {
    const id = crypto.randomUUID();
    const sample = state.user ? bank.slice(0, sessionSize) : bank.slice(0, 3);
    const attempt: QuizAttempt = {
      id,
      topicId: topic.id,
      mode,
      questionIds: sample.map((q) => q.id),
      questions: sample,
      releaseVersion: topic.version,
      guest: !state.user,
      answers: {},
      confidence: {},
      flags: [],
      index: 0,
      started: new Date().toISOString(),
      timed,
    };
    if (await commit((s) => ({ ...s, attempts: [attempt, ...s.attempts] })))
      navigate(`/topics/${topic.id}/quiz/run/${id}`);
  };
  return (
    <>
      <PageTitle
        title={`${topic.title}: MCQ assessment`}
        detail={`${bank.length} questions · ${state.user ? "Saved automatically" : "Guest sample: first 3 questions"}`}
      />
      {active && (
        <Card className="hero-card">
          <StatusBadge status="In progress" />
          <h2>Resume saved attempt</h2>
          <ProgressStrip
            value={Object.keys(active.answers).length}
            total={active.questionIds.length}
            label="Questions answered"
          />
          <div className="row wrap">
            <LinkButton
              to={`/topics/${topic.id}/quiz/run/${active.id}`}
              variant="secondary"
            >
              Resume attempt <ArrowRight size={16} />
            </LinkButton>
            <Button variant="ghost" onClick={() => setDiscard(true)}>
              Discard
            </Button>
          </div>
        </Card>
      )}
      {state.user && (
        <section className="section">
          <h2>Choose a session</h2>
          <div className="grid three">
            {(
              [
                ["quick", "Quick practice", 5],
                ["topic", "Topic practice", 10],
                ["full", "Full assessment", 0],
              ] as const
            ).map(([key, label, size]) => (
              <label
                key={key}
                className={`card radio-card ${length === key ? "selected" : ""}`}
              >
                <div className="row between">
                  <strong>{label}</strong>
                  <input
                    type="radio"
                    name="length"
                    checked={length === key}
                    onChange={() => setLength(key)}
                  />
                </div>
                <StatusBadge
                  status={
                    key === "full"
                      ? "Feedback depends on mode"
                      : "Immediate feedback"
                  }
                />
                <small>
                  {key === "full"
                    ? `${bank.length} questions`
                    : `${Math.min(size, bank.length)} of ${bank.length} questions`}
                </small>
              </label>
            ))}
          </div>
        </section>
      )}
      <section className="section">
        <h2>Choose assessment mode</h2>
        <div className="grid two">
          {(["practice", "test"] as const).map((m) => (
            <label
              key={m}
              className={`card radio-card ${mode === m ? "selected" : ""}`}
            >
              <div className="row between">
                <strong>{m === "practice" ? "Practice" : "Test"}</strong>
                <input
                  type="radio"
                  name="mode"
                  checked={mode === m}
                  onChange={() => setMode(m)}
                />
              </div>
              <StatusBadge
                status={
                  m === "practice" ? "Immediate feedback" : "Feedback on finish"
                }
              />
              <p>
                {m === "practice"
                  ? "Immediate explanation after every question. Retry missed items to check your reasoning before moving on."
                  : "Answer all questions first, then review your score, missed concepts, and explanations together."}
              </p>
              <small>
                {state.user
                  ? "Full question bank available"
                  : "Guest sample · 3 questions"}
              </small>
            </label>
          ))}
        </div>
      </section>
      <Card>
        <label className="row">
          <input
            type="checkbox"
            checked={!timed}
            onChange={(e) => setTimed(!e.target.checked)}
          />
          <span>
            <strong>Untimed mode (default)</strong>
            <br />
            <small>Uncheck to enable a soft 10-minute pace reminder.</small>
          </span>
        </label>
        <div className="row end">
          <Button
            disabled={busy || !!active || !bank.length}
            onClick={() => void start()}
          >
            Start {mode} <ArrowRight size={16} />
          </Button>
        </div>
      </Card>
      <section className="section">
        <h2>Attempt history</h2>
        <Card className="list-card">
          {attempts.filter((a) => a.completed).length ? (
            attempts
              .filter((a) => a.completed)
              .map((a) => (
                <div className="list-row" key={a.id}>
                  <span>
                    <strong>{a.mode}</strong>
                    <br />
                    <small>{formatDate(a.started)}</small>
                  </span>
                  <StatusBadge
                    status={`${a.score}/${a.questionIds.length} correct`}
                    tone="neutral"
                  />
                  <LinkButton
                    to={`/topics/${topic.id}/quiz/results/${a.id}`}
                    variant="secondary"
                  >
                    Review
                  </LinkButton>
                </div>
              ))
          ) : (
            <p className="padded muted">No completed attempts yet.</p>
          )}
        </Card>
      </section>
      {discard && (
        <Confirm
          title="Discard saved attempt?"
          message="Your answers for this attempt will be removed."
          action="Confirm discard"
          onClose={() => setDiscard(false)}
          onConfirm={async () => {
            if (
              await commit(
                (s) => ({
                  ...s,
                  attempts: s.attempts.filter((a) => a.id !== active?.id),
                }),
                "Attempt discarded.",
              )
            )
              setDiscard(false);
          }}
        />
      )}
    </>
  );
}
export function QuizRunner() {
  const { attemptId } = useParams();
  const { state, update, commit, busy } = useMock();
  const topic = useTopic(true);
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const [now, setNow] = useState(Date.now());
  const attempt = visibleAttempts(state).find(
    (a) => a.id === attemptId && a.topicId === topic?.id,
  );
  useEffect(() => {
    if (!attempt?.timed) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [attempt?.timed]);
  if (!topic || !attempt) return <AsyncState title="Attempt unavailable" />;
  if (attempt.completed)
    return (
      <Card>
        <h2>This attempt is complete</h2>
        <LinkButton to={`/topics/${topic.id}/quiz/results/${attempt.id}`}>
          View results
        </LinkButton>
      </Card>
    );
  const bank = attemptQuestions(state, attempt);
  const question = bank.find(
    (q) => q.id === attempt.questionIds[attempt.index],
  );
  if (!question) return <AsyncState title="Question unavailable" />;
  const answered = Object.keys(attempt.answers).length;
  const selected = attempt.answers[question.id];
  const flagged = attempt.flags.includes(question.id);
  const change = (patch: Partial<QuizAttempt>) =>
    update((s) => ({
      ...s,
      attempts: s.attempts.map((a) =>
        a.id === attempt.id ? { ...a, ...patch } : a,
      ),
    }));
  const submit = async () => {
    const score = bank.filter(
      (q) =>
        attempt.questionIds.includes(q.id) &&
        isCorrect(q, attempt.answers[q.id]),
    ).length;
    if (
      await commit(
        (s) => ({
          ...s,
          attempts: s.attempts.map((a) =>
            a.id === attempt.id
              ? { ...a, score, completed: new Date().toISOString() }
              : a,
          ),
        }),
        "Attempt submitted.",
      )
    )
      navigate(`/topics/${topic.id}/quiz/results/${attempt.id}`);
  };
  const remaining = Math.max(
    0,
    600 - Math.floor((now - new Date(attempt.started).getTime()) / 1000),
  );
  return (
    <>
      <div className="row between wrap">
        <span className="eyebrow">
          {topic.title} · {attempt.mode} mode
        </span>
        <span className="row">
          <StatusBadge status="Saved" tone="success" />
          {attempt.timed && (
            <span className="row">
              <Clock3 size={16} />
              {Math.floor(remaining / 60)}:
              {String(remaining % 60).padStart(2, "0")}{" "}
              {remaining === 0 ? "– soft reminder" : ""}
            </span>
          )}
          <LinkButton to={`/topics/${topic.id}/quiz`} variant="secondary">
            Save & exit
          </LinkButton>
        </span>
      </div>
      <ProgressStrip
        value={answered}
        total={attempt.questionIds.length}
        label="Questions answered"
      />
      <div className="grid focus-grid">
        <Card>
          <div className="row between wrap">
            <small>
              Question {attempt.index + 1} of {attempt.questionIds.length} ·{" "}
              {question.concept}
            </small>
            <Button
              variant={flagged ? "primary" : "secondary"}
              onClick={() =>
                change({
                  flags: flagged
                    ? attempt.flags.filter((f) => f !== question.id)
                    : [...attempt.flags, question.id],
                })
              }
            >
              <Flag size={16} /> {flagged ? "Flagged" : "Flag for review"}
            </Button>
          </div>
          <h2 className="question-title">{question.stem}</h2>
          {Array.isArray(question.answer) && (
            <small>Select all that apply.</small>
          )}
          <div className="stack">
            {question.options.map((option, i) => (
              <label
                key={i}
                className={`answer ${answerOptions(selected).includes(i) ? "selected" : ""}`}
              >
                <input
                  type={Array.isArray(question.answer) ? "checkbox" : "radio"}
                  name={question.id}
                  checked={answerOptions(selected).includes(i)}
                  onChange={() => {
                    const next = chooseAnswer(question, selected, i);
                    const answers = { ...attempt.answers, [question.id]: next };
                    if (!answerOptions(next).length)
                      delete answers[question.id];
                    change({ answers });
                  }}
                />
                <span>
                  <strong>{String.fromCharCode(65 + i)}.</strong> {option}
                </span>
              </label>
            ))}
          </div>
          {attempt.mode === "practice" && selected !== undefined && (
            <div
              className={`notice ${isCorrect(question, selected) ? "notice-success" : "notice-error"}`}
            >
              <strong>
                {isCorrect(question, selected) ? "Correct" : "Try again"}
              </strong>
              <p>{question.explanation}</p>
            </div>
          )}
          <div className="section">
            <small>How confident are you?</small>
            <div className="row wrap">
              {["Low", "Medium", "High"].map((c) => (
                <Button
                  key={c}
                  variant={
                    attempt.confidence[question.id] === c
                      ? "primary"
                      : "secondary"
                  }
                  onClick={() =>
                    change({
                      confidence: { ...attempt.confidence, [question.id]: c },
                    })
                  }
                >
                  {c}
                </Button>
              ))}
            </div>
          </div>
          <div className="row between wrap">
            <Button
              variant="secondary"
              disabled={attempt.index === 0}
              onClick={() => change({ index: attempt.index - 1 })}
            >
              <ArrowLeft size={16} /> Previous
            </Button>
            <Button
              disabled={attempt.index === attempt.questionIds.length - 1}
              onClick={() => change({ index: attempt.index + 1 })}
            >
              Next <ArrowRight size={16} />
            </Button>
          </div>
        </Card>
        <Card>
          <h3>Question navigator</h3>
          <div className="question-grid">
            {attempt.questionIds.map((id, i) => (
              <button
                aria-label={`Question ${i + 1}${attempt.flags.includes(id) ? ", flagged" : ""}`}
                key={id}
                className={`question-index ${attempt.index === i ? "current" : ""} ${attempt.answers[id] !== undefined ? "answered" : ""}`}
                onClick={() => change({ index: i })}
              >
                {i + 1}
                {attempt.flags.includes(id) && <Flag size={10} />}
              </button>
            ))}
          </div>
          <div className="stack muted">
            <span>● Answered ({answered})</span>
            <span>○ Unanswered ({attempt.questionIds.length - answered})</span>
            <span>⚑ Flagged ({attempt.flags.length})</span>
          </div>
          <Button
            className="full space-top"
            onClick={() => setConfirm(true)}
            disabled={busy}
          >
            Submit attempt
          </Button>
        </Card>
      </div>
      {confirm && (
        <Confirm
          title="Submit attempt?"
          message={`${answered} of ${attempt.questionIds.length} answered. Your attempt will be scored and locked.`}
          action="Confirm submit"
          onClose={() => setConfirm(false)}
          onConfirm={() => void submit()}
        />
      )}
    </>
  );
}
export function QuizResults() {
  const { attemptId } = useParams();
  const topic = useTopic(true);
  const { state, commit, busy } = useMock();
  const [all, setAll] = useState(false);
  const attempt = visibleAttempts(state).find(
    (a) => a.id === attemptId && a.completed && a.topicId === topic?.id,
  );
  if (!topic || !attempt) return <AsyncState title="Results unavailable" />;
  const bank = attemptQuestions(state, attempt);
  const missed = bank.filter((q) => !isCorrect(q, attempt.answers[q.id]));
  const concepts = [...new Set(bank.map((q) => q.concept))];
  const add = async () => {
    const items: ReviewItem[] = missed.map((q) => ({
      id: `${topic.id}-${q.id}`,
      topicId: topic.id,
      activity: "quiz",
      itemId: q.id,
      title: q.stem,
      question: q,
      concept: q.concept,
      due: new Date().toISOString().slice(0, 10),
    }));
    await commit(
      (s) => ({
        ...s,
        review: [
          ...s.review.filter(
            (x) =>
              !items.some(
                (i) => i.itemId === x.itemId && i.topicId === x.topicId,
              ),
          ),
          ...items,
        ],
      }),
      "Missed questions added to Review.",
    );
  };
  return (
    <>
      <PageTitle
        title="MCQ results & review"
        detail={`${topic.title} · ${formatDate(attempt.completed ?? attempt.started)}`}
      />
      <Card className="hero-card">
        <div className="row between wrap">
          <span>
            <small>Assessment complete</small>
            <h1>
              {attempt.score} / {attempt.questionIds.length} correct
            </h1>
          </span>
          <ClipboardList size={40} />
        </div>
        <ProgressStrip
          value={attempt.score ?? 0}
          total={attempt.questionIds.length}
          label="Score"
        />
        <div className="row wrap">
          <Button
            disabled={!missed.length || busy || !state.user}
            variant="secondary"
            onClick={() => void add()}
          >
            Add {missed.length} items to Review
          </Button>
          <Link to={`/topics/${topic.id}/quiz`} className="button button-ghost">
            New attempt
          </Link>
        </div>
      </Card>
      <Card>
        <h2>Concept-wise breakdown</h2>
        {concepts.map((c) => {
          const list = bank.filter((q) => q.concept === c);
          return (
            <ProgressStrip
              key={c}
              label={c}
              value={
                list.filter((q) => isCorrect(q, attempt.answers[q.id])).length
              }
              total={list.length}
            />
          );
        })}
      </Card>
      <section className="section">
        <div className="row between wrap">
          <h2>Question review</h2>
          <div className="row">
            <Button
              variant={!all ? "primary" : "secondary"}
              onClick={() => setAll(false)}
            >
              Incorrect & unanswered ({missed.length})
            </Button>
            <Button
              variant={all ? "primary" : "secondary"}
              onClick={() => setAll(true)}
            >
              All questions
            </Button>
          </div>
        </div>
        {(all ? bank : missed).map((q) => (
          <Card key={q.id}>
            <div className="row between">
              <h3>{q.stem}</h3>
              <StatusBadge
                status={
                  isCorrect(q, attempt.answers[q.id]) ? "Correct" : "Incorrect"
                }
                tone={isCorrect(q, attempt.answers[q.id]) ? "success" : "error"}
              />
            </div>
            <p>Your answer: {displayAnswer(q, attempt.answers[q.id])}</p>
            <p className="success row">
              <Check size={17} /> {displayAnswer(q, q.answer)}
            </p>
            <p>{q.explanation}</p>
          </Card>
        ))}
        {!all && !missed.length && <AsyncState title="All questions correct" />}
      </section>
      <LinkButton to={`/topics/${topic.id}`} variant="secondary">
        Back to topic
      </LinkButton>
    </>
  );
}
