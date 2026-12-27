import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  Flag,
  Clock3,
} from "lucide-react";
import { useMock } from "../../app/MockStateContext";
import {
  AsyncState,
  Button,
  Card,
  Confirm,
  Dialog,
  LinkButton,
  PageTitle,
  ProgressStrip,
  StatusBadge,
  formatDate,
} from "../../components/ui";
import { useCatalog } from "../catalog/useCatalog";
import {
  quizApi,
  readSample,
  storeSample,
  type Answer,
  type Confidence,
  type Feedback,
  type LiveAttempt,
  type RetryFeedback,
  type SafeQuestion,
  type Selection,
} from "../../services/api/quizAdapter";
import type { QuizMode, Topic } from "../../types";

type Resource<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; message: string };
export function useQuizResource<T>(read: () => Promise<T>) {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<Resource<T>>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setResult({ status: "loading" });
    void read().then(
      (data) => {
        if (!cancelled) setResult({ status: "ready", data });
      },
      (error) => {
        if (!cancelled) setResult({ status: "error", message: message(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [read, request]);
  return { result, retry: () => setRequest((n) => n + 1) };
}
function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Quiz service unavailable. Please retry.";
}
export function quizPath(topic: Topic) {
  return `/learn/${topic.courseId}/${topic.slug ?? topic.id}/quiz`;
}
function QuizPage({ page }: { page: "setup" | "runner" | "result" }) {
  const { topicId, topicSlug, courseSlug, attemptId } = useParams();
  const { state, liveAuth } = useMock();
  const { result, retry } = useCatalog();
  if (liveAuth.loading || result.status === "loading")
    return <AsyncState kind="loading" title="Loading assessment" />;
  if (liveAuth.error)
    return (
      <AsyncState
        kind="error"
        title="Session unavailable"
        detail={liveAuth.error}
        retry={liveAuth.refreshProfile}
      />
    );
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Catalog unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const topic = result.data.topics.find(
    (t) =>
      (t.id === topicId ||
        (!!topicId && t.slug === topicId) ||
        (!!topicSlug && (t.slug === topicSlug || t.id === topicSlug))) &&
      (!courseSlug || t.courseId === courseSlug),
  );
  if (!topic) return <AsyncState title="Assessment unavailable" />;
  const key = `${topic.id}-${liveAuth.userId ?? "guest"}-${attemptId ?? ""}`;
  if (page === "setup")
    return <Setup key={key} topic={topic} signedIn={!!state.user} />;
  if (!attemptId) return <AsyncState title="Attempt unavailable" />;
  return page === "runner" ? (
    <Runner key={key} topic={topic} attemptId={attemptId} />
  ) : (
    <Results key={key} topic={topic} attemptId={attemptId} />
  );
}
export function LiveQuizSetup() {
  return <QuizPage page="setup" />;
}
export function LiveQuizRunner() {
  return <QuizPage page="runner" />;
}
export function LiveQuizResults() {
  return <QuizPage page="result" />;
}

type SessionChoice = "quick" | "topic" | "full";
const sessionChoices: {
  key: SessionChoice;
  label: string;
  size: number;
  detail: string;
}[] = [
  { key: "quick", label: "Quick practice", size: 5, detail: "Short warm-up. Retry a miss or reveal the reasoning when you’re ready." },
  { key: "topic", label: "Topic practice", size: 10, detail: "Broader concept coverage with retries and explanations on request." },
  { key: "full", label: "Full assessment", size: 0, detail: "The whole published bank. Practice checks answers; test reveals feedback at the end." },
];

function Setup({ topic, signedIn }: { topic: Topic; signedIn: boolean }) {
  const navigate = useNavigate();
  const path = quizPath(topic);
  const load = useCallback(() => quizApi.overview(topic.id), [topic.id]);
  const { result, retry } = useQuizResource(load);
  const [mode, setMode] = useState<QuizMode>("practice");
  const [session, setSession] = useState<SessionChoice>("quick");
  const [timed, setTimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [deletePrevious, setDeletePrevious] = useState(true);
  const [focusSessionAfterRefresh, setFocusSessionAfterRefresh] = useState(false);
  useEffect(() => {
    if (!focusSessionAfterRefresh || result.status !== "ready") return;
    const choices = document.getElementById("quiz-session-choices");
    choices?.scrollIntoView({ behavior: "smooth", block: "start" });
    choices?.focus({ preventScroll: true });
    setFocusSessionAfterRefresh(false);
  }, [focusSessionAfterRefresh, result.status]);
  const start = async () => {
    setBusy(true);
    setError("");
    try {
      const attempt =
        signedIn && session !== "full"
          ? await quizApi.startSession(topic.id, session === "quick" ? 5 : 10)
          : await quizApi.start(topic.id, mode, timed);
      navigate(`${path}/${attempt.id}`);
    } catch (error) {
      const text = message(error);
      setError(text);
      setSessionUnavailable(/Short practice sessions are not available/i.test(text));
    } finally {
      setBusy(false);
    }
  };
  const prepareNew = async () => {
    setBusy(true);
    setError("");
    try {
      await quizApi.prepareNewAttempt(topic.id, deletePrevious);
      setConfirmNew(false);
      setDeletePrevious(true);
      setFocusSessionAfterRefresh(true);
      retry();
    } catch (failure) {
      setError(message(failure));
    } finally { setBusy(false); }
  };
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading quiz availability" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Quiz unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const { count, attempts } = result.data;
  const active = attempts.find((a) => a.status === "in_progress");
  const planned =
    session === "full" ? count : Math.min(session === "quick" ? 5 : 10, count);
  return (
    <>
      <PageTitle
        title={`${topic.title}: MCQ assessment`}
        detail={`${count} published questions · ${signedIn ? "Saved automatically" : `Guest sample: ${Math.min(count, 3)} questions`}`}
      />
      {active && (
        <Card className="hero-card">
          <StatusBadge status="In progress" />
          <h2>Resume saved {active.mode} attempt</h2>
          <ProgressStrip
            value={active.answered}
            total={active.total}
            label="Questions answered"
          />
          <div className="row wrap">
            <LinkButton to={`${path}/${active.id}`}>
              Resume attempt <ArrowRight size={16} />
            </LinkButton>
            {signedIn && <Button variant="danger" onClick={() => { setDeletePrevious(true); setConfirmNew(true); }}>
              Start new
            </Button>}
          </div>
        </Card>
      )}
      <section id="quiz-session-choices" className="section" tabIndex={-1}>
        <h2>{signedIn ? "Choose a session" : "Guest sample"}</h2>
        <div className="grid three">
          {sessionChoices.map((choice) => (
            <label
              key={choice.key}
              className={`card radio-card ${session === choice.key ? "selected" : ""}`}
            >
              <div className="row between">
                <strong>{choice.label}</strong>
                <input
                  type="radio"
                  name="session"
                  checked={session === choice.key}
                  disabled={!signedIn && choice.key !== "quick"}
                  onChange={() => setSession(choice.key)}
                />
              </div>
              <StatusBadge
                status={
                  choice.key === "full"
                    ? "Feedback depends on mode"
                    : "Immediate feedback"
                }
              />
              <p>{choice.detail}</p>
              <small>
                {choice.key === "full"
                  ? `${count} questions`
                  : `${Math.min(choice.size, count)} of ${count} questions`}
              </small>
            </label>
          ))}
        </div>
        {!signedIn && (
          <p className="muted">
            Guests try a {Math.min(count, 3)}-question sample with immediate
            feedback. Sign in for short practice sessions and saved history.
          </p>
        )}
      </section>
      {signedIn && session === "full" && (
        <section className="section">
          <h2>Choose assessment mode</h2>
          <div className="grid two">
            {(["practice", "test"] as const).map((m) => (
              <label
                className={`card radio-card ${mode === m ? "selected" : ""}`}
                key={m}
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
                    ? "Check each answer, retry a miss, and reveal explanations when you’re ready."
                    : "Answer the full question bank, then review your score and explanations."}
                </p>
              </label>
            ))}
          </div>
        </section>
      )}
      <Card>
        {signedIn ? (
          session === "full" ? (
            <label className="row">
              <input
                type="checkbox"
                checked={!timed}
                onChange={(e) => setTimed(!e.target.checked)}
              />
              <span>
                <strong>Untimed mode (default)</strong>
                <br />
                <small>Uncheck for a soft 10-minute pace reminder.</small>
              </span>
            </label>
          ) : (
            <p className="muted">
              {session === "quick" ? "Five" : "Ten"} questions, or fewer when
              the bank is smaller. Answers are saved and can be resumed.
            </p>
          )
        ) : (
          <p>
            Sign in to save scores and history and unlock the full question
            bank.{" "}
            <LinkButton
              to={`/auth/sign-in?next=${encodeURIComponent(path)}`}
              variant="secondary"
            >
              Sign in
            </LinkButton>
          </p>
        )}
        {error && (
          <div role="alert" className="notice notice-error">
            <p>{error}</p>
            {sessionUnavailable && session !== "full" && (
              <Button
                variant="secondary"
                onClick={() => {
                  setSession("full");
                  setError("");
                  setSessionUnavailable(false);
                }}
              >
                Use full assessment
              </Button>
            )}
          </div>
        )}
        <div className="row end">
          <Button
            disabled={busy || !!active || count === 0}
            onClick={() => void start()}
          >
            {busy
              ? "Starting…"
              : !signedIn
                ? "Start sample"
                : session === "full"
                  ? `Start ${mode}`
                  : `Start ${planned}-question practice`}{" "}
            <ArrowRight size={16} />
          </Button>
        </div>
      </Card>
      {confirmNew && <Dialog title="Clear this attempt and choose a session?" onClose={() => { if (!busy) setConfirmNew(false); }}>
        <p>This removes the current unfinished attempt. After confirming, you’ll stay here to choose Quick practice, Topic practice, or Full assessment. Nothing starts until you select a session and click its start button.</p>
        <label className="row start-new-delete-option">
          <input type="checkbox" checked={deletePrevious} onChange={event => setDeletePrevious(event.target.checked)} />
          <span><strong>Delete all previous attempt history</strong><br />
            <small>Also permanently removes submitted attempts, their answers and retries, and review reminders for this topic.</small>
          </span>
        </label>
        {!deletePrevious && <p className="muted">Submitted attempt history will be kept. The current unfinished attempt will still be removed so a new one can start.</p>}
        {error && <p role="alert" className="notice notice-error">{error}</p>}
        <div className="row end wrap">
          <Button variant="secondary" disabled={busy} onClick={() => setConfirmNew(false)}>Cancel</Button>
          <Button variant="danger" disabled={busy} onClick={() => void prepareNew()}>
            {busy ? "Clearing history…" : "Confirm and choose a session"}
          </Button>
        </div>
      </Dialog>}
      <section className="section">
        <h2>Attempt history</h2>
        <Card className="list-card">
          {attempts.filter((a) => a.status === "submitted").length ? (
            attempts
              .filter((a) => a.status === "submitted")
              .map((a) => (
                <div className="list-row" key={a.id}>
                  <span>
                    <strong>{a.mode}</strong>
                    <br />
                    <small>{formatDate(a.started_at)}</small>
                  </span>
                  <StatusBadge status={`${a.score}/${a.total} correct`} />
                  <LinkButton variant="secondary" to={`${path}/${a.id}/result`}>
                    Review
                  </LinkButton>
                </div>
              ))
          ) : (
            <p className="padded muted">No completed attempts yet.</p>
          )}
        </Card>
      </section>
    </>
  );
}

function Runner({ topic, attemptId }: { topic: Topic; attemptId: string }) {
  const load = useCallback(async () => {
    if (attemptId.startsWith("sample-")) {
      const sample = readSample(topic.id, attemptId);
      if (!sample)
        throw new Error("This guest sample has expired. Start a new sample.");
      return sample;
    }
    return quizApi.start(topic.id, "practice", false, attemptId);
  }, [topic.id, attemptId]);
  const { result, retry } = useQuizResource(load);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading saved questions" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Attempt unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  if (result.data.status === "submitted")
    return (
      <Card>
        <h2>This attempt is complete</h2>
        <LinkButton to={`${quizPath(topic)}/${attemptId}/result`}>
          View results
        </LinkButton>
      </Card>
    );
  if (result.data.status !== "in_progress")
    return <AsyncState title="This attempt is closed" />;
  return <RunnerBody topic={topic} initial={result.data} />;
}

function defaultAnswer(id: string): Answer {
  return {
    question_id: id,
    selected_option: null,
    confidence: null,
    flagged: false,
    committed_at: null,
    feedback: null,
  };
}
function options(selection: Selection) {
  return selection === null
    ? []
    : Array.isArray(selection)
      ? selection
      : [selection];
}
function sameSelection(a: Selection, b: Selection) {
  return options(a).slice().sort((x, y) => x - y).join(",") ===
    options(b).slice().sort((x, y) => x - y).join(",");
}
function displaySelection(question: SafeQuestion, selection: Selection) {
  return (
    options(selection)
      .map((i) => `${String.fromCharCode(65 + i)}. ${question.options[i]}`)
      .join("; ") || "Unanswered"
  );
}
function RunnerBody({
  topic,
  initial,
}: {
  topic: Topic;
  initial: LiveAttempt;
}) {
  const [attempt, setAttempt] = useState(initial);
  const initialIndex = Math.max(
    0,
    initial.questions.findIndex(
      (q) =>
        initial.answers.find((a) => a.question_id === q.id)?.selected_option ==
        null,
    ),
  );
  const [index, setIndex] = useState(initialIndex);
  const [status, setStatus] = useState<"saved" | "saving" | "retry">("saved");
  const [pending, setPending] = useState<Answer | null>(null);
  const [working, setWorking] = useState(false);
  const [retryMode, setRetryMode] = useState<Record<string, boolean>>({});
  const [retrySelections, setRetrySelections] = useState<Record<string, Selection>>({});
  const [retryLastSelections, setRetryLastSelections] = useState<Record<string, Selection>>({});
  const [retryConfidence, setRetryConfidence] = useState<Record<string, Confidence>>({});
  const [retryFeedback, setRetryFeedback] = useState<Record<string, RetryFeedback>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [now, setNow] = useState(Date.now());
  const lock = useRef(false);
  const navigate = useNavigate();
  const path = quizPath(topic);
  const question = attempt.questions[index];
  const answer =
    attempt.answers.find((a) => a.question_id === question?.id) ??
    defaultAnswer(question?.id ?? "");
  const questionId = question?.id ?? "";
  const retrying = !!retryMode[questionId];
  const answerRevealed = !!revealed[questionId];
  const feedback: Feedback | null = retryFeedback[questionId] ?? answer.feedback;
  const selectedForDisplay = retrying
    ? retrySelections[questionId] ?? answer.selected_option
    : answer.selected_option;
  const confidenceForDisplay = retrying
    ? retryConfidence[questionId] ?? answer.confidence
    : answer.confidence;
  const answered = attempt.answers.filter(
    (a) => options(a.selected_option).length,
  ).length;
  const update = (next: Answer) =>
    setAttempt((a) => ({
      ...a,
      answers: [
        ...a.answers.filter((x) => x.question_id !== next.question_id),
        next,
      ],
    }));
  useEffect(() => {
    if (!initial.timed) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [initial.timed]);
  if (!question) return <AsyncState title="No questions assigned" />;
  const save = async (next: Answer) => {
    if (lock.current) return;
    lock.current = true;
    setError("");
    setStatus("saving");
    setPending(next);
    update(next);
    try {
      if (attempt.guest)
        storeSample(topic.id, {
          ...attempt,
          answers: [
            ...attempt.answers.filter(
              (a) => a.question_id !== next.question_id,
            ),
            next,
          ],
        });
      else await quizApi.save(attempt.id, next);
      setPending(null);
      setStatus("saved");
    } catch (error) {
      setError(message(error));
      setStatus("retry");
    } finally {
      lock.current = false;
    }
  };
  const check = async () => {
    if (lock.current || status !== "saved") return;
    lock.current = true;
    setWorking(true);
    setError("");
    try {
      const feedback = attempt.guest
        ? await quizApi.guestCheck(topic.id, question.id, answer.selected_option)
        : await quizApi.check(attempt.id, question.id);
      update({ ...answer, feedback, committed_at: new Date().toISOString() });
    } catch (error) {
      setError(message(error));
    } finally {
      lock.current = false;
      setWorking(false);
    }
  };
  const checkRetry = async () => {
    const selected = retrySelections[questionId] ?? answer.selected_option;
    const previous = retryLastSelections[questionId] ?? answer.selected_option;
    if (lock.current || !options(selected).length || !retrying || sameSelection(selected, previous)) return;
    lock.current = true;
    setWorking(true);
    setError("");
    try {
      const result = attempt.guest
        ? await quizApi.guestCheck(topic.id, question.id, selected)
        : await quizApi.retryPractice(attempt.id, question.id, selected, retryConfidence[questionId] ?? answer.confidence);
      const retryNo = "retry_no" in result
        ? result.retry_no
        : (retryFeedback[questionId]?.retry_no ?? 0) + 1;
      setRetryFeedback(previous => ({ ...previous, [questionId]: { ...result, retry_no: retryNo } }));
      setRetryLastSelections(previous => ({ ...previous, [questionId]: selected }));
      setRetryMode(previous => ({ ...previous, [questionId]: false }));
    } catch (failure) {
      setError(message(failure));
    } finally {
      lock.current = false;
      setWorking(false);
    }
  };
  const submit = async () => {
    if (lock.current || status !== "saved") return;
    lock.current = true;
    setWorking(true);
    setError("");
    try {
      if (attempt.guest)
        storeSample(topic.id, { ...attempt, status: "submitted" });
      else await quizApi.submit(attempt.id);
      navigate(`${path}/${attempt.id}/result`);
    } catch (error) {
      setError(message(error));
      setConfirm(false);
    } finally {
      lock.current = false;
      setWorking(false);
    }
  };
  const busy = status === "saving" || working;
  const blocked = busy || status === "retry";
  const committed = !!answer.committed_at;
  const remaining = Math.max(
    0,
    600 - Math.floor((now - new Date(attempt.started_at).getTime()) / 1000),
  );
  const choose = (i: number) => {
    const selected = retrying ? retrySelections[questionId] ?? answer.selected_option : answer.selected_option;
    const current = options(selected);
    const next =
      question.question_type === "single_choice"
        ? i
        : current.includes(i)
          ? current.filter((n) => n !== i)
          : [...current, i].sort((a, b) => a - b);
    if (committed) {
      if (!retrying || answerRevealed) return;
      setRetrySelections(previous => ({
        ...previous,
        [questionId]: Array.isArray(next) && !next.length ? null : next,
      }));
      return;
    }
    void save({
      ...answer,
      selected_option: Array.isArray(next) && !next.length ? null : next,
      ...(attempt.guest ? { feedback: null, committed_at: null } : {}),
    });
  };
  return (
    <>
      <div className="row between wrap">
        <span className="eyebrow">
          {topic.title} ·{" "}
          {attempt.guest ? "Guest sample" : `${attempt.mode} mode`}
        </span>
        <div className="row wrap" aria-live="polite">
          <StatusBadge
            status={
              status === "saving"
                ? "Saving…"
                : status === "retry"
                  ? "Retry"
                  : "Saved"
            }
            tone={status === "saved" ? "success" : "neutral"}
          />
          {status === "retry" && pending && (
            <Button variant="secondary" onClick={() => void save(pending)}>
              Retry save
            </Button>
          )}
          {attempt.timed && (
            <span className="row">
              <Clock3 size={16} />
              {Math.floor(remaining / 60)}:
              {String(remaining % 60).padStart(2, "0")}
            </span>
          )}
          <Button
            variant="secondary"
            disabled={blocked || retrying}
            onClick={() => navigate(path)}
          >
            Save & exit
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="notice notice-error">
          {error}
        </p>
      )}
      <ProgressStrip
        value={answered}
        total={attempt.questions.length}
        label="Questions answered"
      />
      <div className="grid focus-grid quiz-runner-grid">
        <Card>
          <div className="row between wrap">
            <small>
              Question {index + 1} of {attempt.questions.length} ·{" "}
              {question.concept_tag}
            </small>
            <Button
              variant={answer.flagged ? "primary" : "secondary"}
              disabled={blocked}
              onClick={() => void save({ ...answer, flagged: !answer.flagged })}
            >
              <Flag size={16} />
              {answer.flagged ? "Flagged" : "Flag for review"}
            </Button>
          </div>
          <h2 className="question-title">{question.question}</h2>
          {question.code_snippet && (
            <pre className="code-block">
              <code>{question.code_snippet}</code>
            </pre>
          )}
          {question.question_type === "multiple_select" && (
            <small>Select all that apply.</small>
          )}
          <div className="stack">
            {question.options.map((option, i) => (
              <label
                className={`answer ${options(selectedForDisplay).includes(i) ? "selected" : ""}`}
                key={i}
              >
                <input
                  type={
                    question.question_type === "multiple_select"
                      ? "checkbox"
                      : "radio"
                  }
                  name={question.id}
                  checked={options(selectedForDisplay).includes(i)}
                  disabled={blocked || (committed && !retrying) || answerRevealed}
                  onChange={() => choose(i)}
                />
                <span>
                  <strong>{String.fromCharCode(65 + i)}.</strong> {option}
                </span>
              </label>
            ))}
          </div>
          <div className="section">
            <small>How confident are you?</small>
            <div className="row wrap">
              {(["low", "medium", "high"] as Confidence[]).map(
                (c) =>
                  c && (
                    <Button
                      key={c}
                      disabled={blocked || (committed && !retrying) || answerRevealed}
                      variant={
                        confidenceForDisplay === c ? "primary" : "secondary"
                      }
                      onClick={() => retrying
                        ? setRetryConfidence(previous => ({ ...previous, [questionId]: c }))
                        : void save({ ...answer, confidence: c })}
                    >
                      {c[0].toUpperCase() + c.slice(1)}
                    </Button>
                  ),
              )}
            </div>
          </div>
          {attempt.mode === "practice" && !committed && (
            <Button
              disabled={blocked || !options(answer.selected_option).length}
              onClick={() => void check()}
            >
              {working ? "Checking…" : "Check answer"}
            </Button>
          )}
          {attempt.guest && (
            <p className="muted">
              This guest sample is temporary and is not saved to your account.{" "}
              <Link className="text-link" to={`/auth/sign-in?next=${encodeURIComponent(path)}`}>
                Sign in
              </Link>{" "}
              to keep your progress, history and the full question bank.
            </p>
          )}
          <div className="row between wrap space-top">
            <Button
              variant="secondary"
              disabled={blocked || retrying || index === 0}
              onClick={() => setIndex((i) => i - 1)}
            >
              <ArrowLeft size={16} /> Previous
            </Button>
            <Button
              disabled={blocked || retrying || index === attempt.questions.length - 1}
              onClick={() => setIndex((i) => i + 1)}
            >
              Next <ArrowRight size={16} />
            </Button>
          </div>
        </Card>
        <aside className="quiz-runner-sidebar" aria-label="Question navigation and feedback">
          <Card>
            <h3>Question navigator</h3>
            <div className="question-grid">
              {attempt.questions.map((q, i) => {
                const a = attempt.answers.find((x) => x.question_id === q.id);
                return (
                  <button
                    key={q.id}
                    aria-label={`Question ${i + 1}${a?.flagged ? ", flagged" : ""}`}
                    className={`question-index ${index === i ? "current" : ""} ${a?.selected_option != null ? "answered" : ""}`}
                    disabled={blocked || retrying}
                    onClick={() => setIndex(i)}
                  >
                    {i + 1}
                    {a?.flagged && <Flag size={10} />}
                  </button>
                );
              })}
            </div>
            <div className="stack muted">
              <span>● Answered ({answered})</span>
              <span>○ Unanswered ({attempt.questions.length - answered})</span>
              <span>
                ⚑ Flagged ({attempt.answers.filter((a) => a.flagged).length})
              </span>
            </div>
            <Button
              className="full space-top"
              disabled={blocked || retrying}
              onClick={() => setConfirm(true)}
            >
              {attempt.guest ? "Finish sample" : "Submit attempt"}
            </Button>
          </Card>
          <Card className="question-coach">
            <h3>{feedback ? "Answer & explanation" : "Reason it out"}</h3>
            <p><strong>Concept:</strong> {question.concept_tag}</p>
            {feedback && !retrying && (
              <div className={`notice ${feedback.correct ? "notice-success" : "notice-error"}`}>
                <strong>{feedback.correct
                  ? retryFeedback[questionId] ? "Correct on retry" : "Correct"
                  : retryFeedback[questionId] ? "Not quite yet" : "Not quite"}</strong>
                {answerRevealed ? <>
                  <p><strong>Answer:</strong> {displaySelection(question, feedback.correct_option)}</p>
                  <p>{feedback.explanation}</p>
                  {feedback.misconception && <p><strong>Why this is easy to miss:</strong> {feedback.misconception}</p>}
                  {feedback.revisit_concept && <p><small>Concept to revisit: {feedback.revisit_concept}</small></p>}
                </> : <p>{feedback.correct
                  ? "Good work. Open the explanation when you’re ready to review the reasoning."
                  : "Take another look at the rule being tested, or reveal the answer when you’re ready."}</p>}
              </div>
            )}
            {feedback && !retrying && !answerRevealed && (
              <div className="row wrap practice-feedback-actions">
                {!feedback.correct && <Button variant="secondary" onClick={() => {
                  setRetrySelections(previous => ({
                    ...previous,
                    [questionId]: retryLastSelections[questionId] ?? answer.selected_option,
                  }));
                  setRetryConfidence(previous => ({ ...previous, [questionId]: answer.confidence }));
                  setRetryMode(previous => ({ ...previous, [questionId]: true }));
                }}>{retryFeedback[questionId] ? "Try another answer" : "Retry question"}</Button>}
                <Button variant={feedback.correct ? "secondary" : "ghost"}
                  onClick={() => setRevealed(previous => ({ ...previous, [questionId]: true }))}>
                  See Answer
                </Button>
              </div>
            )}
            {retrying && (
              <div className="notice retry-prompt">
                <strong>Try a different answer</strong>
                <p>Your first answer is saved. This retry is recorded separately, so your first-try result stays honest.</p>
                <div className="row wrap">
                  <Button variant="secondary" disabled={blocked
                    || !options(retrySelections[questionId] ?? answer.selected_option).length
                    || sameSelection(retrySelections[questionId] ?? answer.selected_option,
                      retryLastSelections[questionId] ?? answer.selected_option)}
                    onClick={() => void checkRetry()}>{working ? "Checking retry…" : "Check retry"}</Button>
                  <Button variant="ghost" disabled={blocked} onClick={() => setRetryMode(previous => ({ ...previous, [questionId]: false }))}>Cancel</Button>
                </div>
              </div>
            )}
            {feedback && answerRevealed && !feedback.correct && (
              <div className="row wrap">
                <LinkButton to={`/topics/${topic.id}`} variant="secondary">Review the lesson</LinkButton>
                {attempt.guest ? (
                  <Link className="text-link" to={`/auth/sign-in?next=${encodeURIComponent(path)}`}>
                    Sign in to save your progress
                  </Link>
                ) : <LinkButton to="/review" variant="secondary">Open review queue</LinkButton>}
              </div>
            )}
            {!feedback && <ol>
              <li>Identify the rule this question tests.</li>
              <li>Check each option against that rule.</li>
              <li>Choose your answer, then record your confidence.</li>
            </ol>}
            {retryFeedback[questionId] && <small>{attempt.guest
              ? `Retry ${retryFeedback[questionId].retry_no} kept for this guest session.`
              : `Retry ${retryFeedback[questionId].retry_no} saved for your learning summary.`}</small>}
          </Card>
        </aside>
      </div>
      {confirm && (
        <Confirm
          title={attempt.guest ? "Finish sample?" : "Submit attempt?"}
          message={`${answered} of ${attempt.questions.length} answered. ${attempt.guest ? "This sample is not saved. Sign in to keep your progress." : "All assigned questions will be scored and locked."}`}
          action={working ? "Submitting…" : "Confirm"}
          onClose={() => {
            if (!working) setConfirm(false);
          }}
          onConfirm={() => void submit()}
        />
      )}
    </>
  );
}

function Results({ topic, attemptId }: { topic: Topic; attemptId: string }) {
  const path = quizPath(topic);
  const load = useCallback(async () => {
    if (attemptId.startsWith("sample-")) {
      const sample = readSample(topic.id, attemptId);
      if (!sample || sample.status !== "submitted")
        throw new Error("Finish the sample first.");
      return { sample, graded: null };
    }
    const graded = await quizApi.result(attemptId);
    if (graded.topic_id !== topic.id)
      throw new Error("Results do not belong to this topic.");
    return { sample: null, graded };
  }, [topic.id, attemptId]);
  const { result, retry } = useQuizResource(load);
  const [all, setAll] = useState(false);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading assessment results" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Results unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const { sample, graded } = result.data;
  if (sample) {
    const answered = sample.answers.filter((a) => a.selected_option !== null);
    const checked = answered.filter((a) => a.feedback);
    const correct = checked.filter((a) => a.feedback?.correct).length;
    return (
      <>
        <Card className="hero-card">
          <h2>Guest sample complete</h2>
          <p>
            {answered.length} of {sample.questions.length} questions answered
            {checked.length
              ? ` · ${correct} of ${checked.length} checked answers correct`
              : ""}
            . This sample is not saved. Sign in to keep your progress, review
            history and unlock the full question bank.
          </p>
          <div className="row wrap">
            <LinkButton to={`/auth/sign-in?next=${encodeURIComponent(path)}`}>
              Sign in
            </LinkButton>
            <LinkButton to={path} variant="secondary">
              Back to assessment
            </LinkButton>
          </div>
        </Card>
        <Card>
          <h2>Your answers</h2>
          {sample.questions.map((q) => {
            const a = sample.answers.find((x) => x.question_id === q.id);
            return (
              <div className="list-row" key={q.id}>
                <span>
                  <strong>{q.question}</strong>
                  <br />
                  <small>
                    Your answer:{" "}
                    {displaySelection(q, a?.selected_option ?? null)}
                  </small>
                </span>
                {a?.feedback ? (
                  <StatusBadge
                    status={a.feedback.correct ? "Correct" : "Incorrect"}
                    tone={a.feedback.correct ? "success" : "error"}
                  />
                ) : (
                  <StatusBadge status="Not checked" />
                )}
                {a?.feedback && (
                  <p>
                    {a.feedback.explanation}
                    {a.feedback.revisit_concept
                      ? ` Concept to revisit: ${a.feedback.revisit_concept}.`
                      : ""}
                  </p>
                )}
              </div>
            );
          })}
        </Card>
      </>
    );
  }
  if (!graded) return <AsyncState title="Results unavailable" />;
  const missed = graded.questions.filter((q) => !q.correct);
  return (
    <>
      <PageTitle
        title="MCQ results & review"
        detail={`${topic.title} · ${formatDate(graded.submitted_at)}`}
      />
      <Card className="hero-card">
        <div className="row between wrap">
          <span>
            <small>Assessment complete</small>
            <h1>
              {graded.score} / {graded.total} correct
            </h1>
          </span>
          <ClipboardList size={40} />
        </div>
        <ProgressStrip
          value={graded.score}
          total={graded.total}
          label="Score"
        />
        <p>Incorrect and low-confidence answers are saved for review.</p>
        <LinkButton to={path} variant="secondary">
          New attempt
        </LinkButton>
      </Card>
      <Card>
        <h2>Concept-wise breakdown</h2>
        {graded.concepts.map((c) => (
          <ProgressStrip
            key={c.concept}
            label={`${c.concept} (n=${c.n})`}
            value={c.correct}
            total={c.n}
          />
        ))}
      </Card>
      <div><LinkButton to="/dashboard" variant="secondary">Back to Overview</LinkButton></div>
      <section className="section">
        <div className="row between wrap">
          <h2>Question review</h2>
          <div className="row wrap">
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
        {!all && !missed.length && (
          <Card>
            <p>All questions were answered correctly.</p>
          </Card>
        )}
        {(all ? graded.questions : missed).map((q) => (
          <Card key={q.id}>
            <div className="row between wrap">
              <h3>{q.question}</h3>
              <StatusBadge
                status={
                  q.correct
                    ? "Correct"
                    : q.selected_option === null
                      ? "Unanswered"
                      : "Incorrect"
                }
                tone={q.correct ? "success" : "neutral"}
              />
            </div>
            {q.code_snippet && (
              <pre>
                <code>{q.code_snippet}</code>
              </pre>
            )}
            <p>
              <strong>Your answer:</strong>{" "}
              {displaySelection(q, q.selected_option)}
            </p>
            <p>
              <strong>Correct answer:</strong>{" "}
              {displaySelection(q, q.correct_option)}
            </p>
            <p>{q.explanation}</p>
            {q.misconception && (
              <p>
                <strong>Common misconception:</strong> {q.misconception}
              </p>
            )}
            {q.timestamp_seconds !== null && (
              <small>
                Lecture timestamp {Math.floor(q.timestamp_seconds / 60)}:
                {String(q.timestamp_seconds % 60).padStart(2, "0")}
              </small>
            )}
          </Card>
        ))}
      </section>
    </>
  );
}
