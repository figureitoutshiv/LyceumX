import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Play,
  RotateCcw,
  Send,
  Lock,
  CheckCircle2,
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
import { useCatalog } from "../catalog/useCatalog";
import { useQuizResource } from "../quiz/LiveQuiz";
import { CodeEditor } from "./Debug";
import {
  debugApi,
  type DebugCategory,
  type DebugChallenge,
  type DebugSubmission,
  type DebugSummaryChallenge,
  type Hint,
  type Reference,
  type RunKind,
} from "../../services/api/debugAdapter";
import type { Topic } from "../../types";

function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Debugging service unavailable. Retry the action.";
}
const debugPath = (topic: Topic) =>
  `/learn/${topic.courseId}/${topic.slug ?? topic.id}/debug`;
const categoryLabels: Record<DebugCategory, string> = {
  independent_pass: "Independent pass",
  assisted_pass: "Assisted pass",
  solution_reviewed: "Solution viewed",
  incomplete: "Incomplete",
};
const active = (submission: DebugSubmission | null) =>
  submission?.state === "queued" || submission?.state === "running";
const outcomeLabel = (submission: DebugSubmission) => {
  if (submission.result?.status === "runner_unavailable")
    return "Runner unavailable (U13)";
  if (submission.state === "queued" || submission.state === "running")
    return submission.state === "queued" ? "Queued" : "Running";
  if (
    submission.outcome === "independent_pass" ||
    submission.outcome === "assisted_pass" ||
    submission.outcome === "solution_reviewed"
  )
    return categoryLabels[submission.outcome];
  if (submission.outcome === "timeout") return "Timed out";
  if (submission.outcome === "error") return "Execution error";
  if (submission.outcome === "failed") return "Tests failed";
  return "Visible tests passed";
};

function DebugPage({ summary = false }: { summary?: boolean }) {
  const { topicId, topicSlug, courseSlug } = useParams();
  const { state, liveAuth } = useMock();
  const { result, retry } = useCatalog();
  if (liveAuth.loading || result.status === "loading")
    return <AsyncState kind="loading" title="Loading debugging lab" />;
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
  if (!topic) return <AsyncState title="Debugging activity unavailable" />;
  if (!state.user)
    return (
      <Card className="empty">
        <Lock size={32} />
        <h2>Sign in to access the debugging lab</h2>
        <p>Your drafts, hints and submissions are saved to your account.</p>
        <LinkButton
          to={`/auth/sign-in?next=${encodeURIComponent(debugPath(topic) + (summary ? "/result" : ""))}`}
        >
          Sign in
        </LinkButton>
      </Card>
    );
  const key = `${topic.id}-${liveAuth.userId}`;
  return summary ? (
    <Summary key={key} topic={topic} />
  ) : (
    <Lab key={key} topic={topic} />
  );
}
export function LiveDebugLab() {
  return <DebugPage />;
}
export function LiveDebugSummary() {
  return <DebugPage summary />;
}

function Lab({ topic }: { topic: Topic }) {
  const [params] = useSearchParams();
  const load = useCallback(() => debugApi.challenges(topic.id), [topic.id]);
  const { result, retry } = useQuizResource(load);
  const [selected, setSelected] = useState<string | null>(() => params.get("challenge"));
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading Python challenges" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Debugging lab unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const challenges = result.data;
  const challenge = challenges.find((c) => c.id === selected) ?? challenges[0];
  if (!challenge)
    return <AsyncState title="No published debugging challenges" />;
  return (
    <>
      <PageTitle
        title={`${topic.title} · Debugging lab`}
        detail={`${challenges.length} Python challenges · Saved to your account`}
      />
      <ChallengeWorkspace
        key={challenge.id}
        topic={topic}
        challenge={challenge}
        challenges={challenges}
        onSelect={(id) => {
          setSelected(id);
          retry();
        }}
      />
    </>
  );
}

function ChallengeWorkspace({
  topic,
  challenge,
  challenges,
  onSelect,
}: {
  topic: Topic;
  challenge: DebugChallenge;
  challenges: DebugChallenge[];
  onSelect: (id: string) => void;
}) {
  const initial = challenge.draft ?? challenge.starter_code;
  const [code, setCode] = useState(initial);
  const [savedCode, setSavedCode] = useState(initial);
  const [hasSavedDraft, setHasSavedDraft] = useState(challenge.draft !== null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [hints, setHints] = useState(challenge.unlocked_hints);
  const [revealed, setRevealed] = useState(challenge.revealed);
  const [reference, setReference] = useState<Reference | null>(null);
  const [category, setCategory] = useState(challenge.category);
  const [submission, setSubmission] = useState<DebugSubmission | null>(
    challenge.latest_submission,
  );
  const [request, setRequest] = useState<{
    id: string;
    code: string;
    kind: RunKind;
  } | null>(null);
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const [pollError, setPollError] = useState("");
  const [pollRetry, setPollRetry] = useState(0);
  const [dialog, setDialog] = useState<"reset" | "reveal" | null>(null);
  const saveLock = useRef(false);
  const actionLock = useRef(false);
  const dirty = code !== savedCode;
  const tooLarge = new TextEncoder().encode(code).length > 32768;
  const pendingId = active(submission) ? submission!.id : null;
  const locked = working || !!request || !!pendingId;

  const persist = useCallback(
    async (snapshot: string) => {
      if (saveLock.current) return;
      saveLock.current = true;
      setSaving(true);
      setSaveError("");
      try {
        await debugApi.save(challenge.id, snapshot);
        setSavedCode(snapshot);
        setHasSavedDraft(true);
      } catch (e) {
        setSaveError(message(e));
      } finally {
        saveLock.current = false;
        setSaving(false);
      }
    },
    [challenge.id],
  );
  useEffect(() => {
    if (!dirty || saving || saveError || tooLarge) return;
    const timer = setTimeout(() => void persist(code), 450);
    return () => clearTimeout(timer);
  }, [code, dirty, saving, saveError, tooLarge, persist]);
  useEffect(() => {
    if (!pendingId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const poll = async () => {
      try {
        let current = await debugApi.submission(pendingId);
        if (active(current)) {
          await debugApi.advance(pendingId);
          current = await debugApi.submission(pendingId);
        }
        if (cancelled) return;
        setSubmission(current);
        if (active(current)) {
          if (++attempts >= 90) {
            setPollError(
              "The submission is still running. Resume polling to retrieve its result.",
            );
            return;
          }
          timer = setTimeout(() => void poll(), 1500);
        } else if (
          current.outcome === "independent_pass" ||
          current.outcome === "assisted_pass" ||
          current.outcome === "solution_reviewed"
        ) {
          const outcome = current.outcome;
          setCategory((previous) =>
            previous === "independent_pass" || outcome === "independent_pass"
              ? "independent_pass"
              : previous === "assisted_pass" || outcome === "assisted_pass"
                ? "assisted_pass"
                : "solution_reviewed",
          );
        }
      } catch (e) {
        if (!cancelled) setPollError(message(e));
      }
    };
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pendingId, pollRetry]);

  const edit = (value: string) => {
    setCode(value);
    setSaveError("");
  };
  const create = async (next: { id: string; code: string; kind: RunKind }) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setWorking(true);
    setActionError("");
    setPollError("");
    setRequest(next);
    try {
      const created = await debugApi.create(
        challenge.id,
        next.id,
        next.code,
        next.kind,
      );
      setSubmission(created);
      setRequest(null);
    } catch (e) {
      setActionError(message(e));
    } finally {
      actionLock.current = false;
      setWorking(false);
    }
  };
  const run = (kind: RunKind) =>
    void create({ id: crypto.randomUUID(), code, kind });
  const hint = async () => {
    if (actionLock.current) return;
    actionLock.current = true;
    setWorking(true);
    setActionError("");
    try {
      const next = await debugApi.hint(challenge.id, hints.length + 1);
      setHints((old) =>
        [...old.filter((h) => h.level !== next.level), next].sort(
          (a, b) => a.level - b.level,
        ),
      );
    } catch (e) {
      setActionError(message(e));
    } finally {
      actionLock.current = false;
      setWorking(false);
    }
  };
  const reveal = async () => {
    if (actionLock.current) return;
    actionLock.current = true;
    setWorking(true);
    setActionError("");
    try {
      const next = await debugApi.reveal(challenge.id);
      setReference(next);
      setRevealed(true);
      setCategory((previous) =>
        previous === "incomplete" ? "solution_reviewed" : previous,
      );
      setDialog(null);
    } catch (e) {
      setActionError(message(e));
      setDialog(null);
    } finally {
      actionLock.current = false;
      setWorking(false);
    }
  };
  const result = submission?.result;
  const canNavigate = !dirty && !saving && !saveError && !working && !request;
  const solved = category !== "incomplete";
  return (
    <>
      <div className="row between wrap">
        <span className="row wrap">
          <StatusBadge
            status={categoryLabels[category]}
            tone={solved ? "success" : "neutral"}
          />
          <small>Python · {challenge.dependency_profile}</small>
          <span role="status">
            <StatusBadge
              status={
                tooLarge
                  ? "Not saved"
                  : saveError
                    ? "Retry save"
                    : saving || dirty
                      ? "Saving…"
                      : hasSavedDraft
                        ? "Saved"
                        : "Ready"
              }
              tone={
                saveError || tooLarge
                  ? "error"
                  : dirty || saving
                    ? "pending"
                    : hasSavedDraft
                      ? "success"
                      : "neutral"
              }
            />
          </span>
        </span>
        <div className="row wrap">
          {canNavigate ? (
            <LinkButton to={`${debugPath(topic)}/result`} variant="secondary">
              View summary
            </LinkButton>
          ) : (
            <Button disabled variant="secondary">
              View summary
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={locked || saving}
            onClick={() => setDialog("reset")}
          >
            <RotateCcw size={16} /> Reset
          </Button>
        </div>
      </div>
      {saveError && (
        <p className="notice notice-error" role="alert">
          {saveError}{" "}
          <Button
            variant="secondary"
            disabled={saving || tooLarge}
            onClick={() => void persist(code)}
          >
            Retry save
          </Button>
        </p>
      )}
      {tooLarge && (
        <p className="notice notice-error" role="alert">
          Code must be at most 32 KiB.
        </p>
      )}
      {actionError && (
        <p className="notice notice-error" role="alert">
          {actionError}{" "}
          {request && !working && (
            <Button variant="secondary" onClick={() => void create(request)}>
              Retry request
            </Button>
          )}
        </p>
      )}
      {pollError && (
        <p className="notice notice-error" role="alert">
          {pollError}{" "}
          <Button
            variant="secondary"
            onClick={() => {
              setPollError("");
              setPollRetry((n) => n + 1);
            }}
          >
            Retry polling
          </Button>
        </p>
      )}
      <div className="grid lab-grid">
        <div className="stack">
          <Card>
            <label className="stack">
              <strong>Challenge</strong>
              <select
                aria-label="Select challenge"
                value={challenge.id}
                disabled={!canNavigate}
                onChange={(e) => onSelect(e.target.value)}
              >
                {challenges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.external_id} · {c.title}
                  </option>
                ))}
              </select>
            </label>
            <h2>{challenge.title}</h2>
            <div className="row wrap">
              <StatusBadge status={challenge.difficulty} />
              <small>
                {challenge.bug_type} · {challenge.concept_tag}
              </small>
            </div>
            <p>{challenge.description}</p>
            <small>
              Entrypoint <code>{challenge.entrypoint}</code>
            </small>
          </Card>
          <Card>
            <h3>Hints & reference</h3>
            <ProgressStrip
              label="Hints unlocked"
              value={hints.length}
              total={challenge.hint_count}
            />
            {hints.map((h: Hint) => (
              <div className="notice" key={h.level}>
                <strong>Hint {h.level}</strong>
                <p>{h.text}</p>
              </div>
            ))}
            <Button
              variant="secondary"
              disabled={locked || hints.length >= challenge.hint_count}
              onClick={() => void hint()}
            >
              {hints.length >= challenge.hint_count
                ? "All hints unlocked"
                : `Unlock hint ${hints.length + 1}`}
            </Button>
            <Button
              variant="secondary"
              disabled={locked}
              onClick={() => setDialog("reveal")}
            >
              <Lock size={16} />
              {revealed
                ? "View reference solution"
                : "Reveal reference solution"}
            </Button>
            {reference && (
              <div className="stack">
                <pre className="code-block">
                  <code>{reference.correct_code}</code>
                </pre>
                <p>{reference.explanation}</p>
                <Button
                  variant="secondary"
                  disabled={locked || saving}
                  onClick={() => edit(reference.correct_code)}
                >
                  Use reference in editor
                </Button>
              </div>
            )}
          </Card>
        </div>
        <Card>
          <div className="row between wrap">
            <h3>Python editor</h3>
            <div className="row wrap">
              <Button
                variant="secondary"
                disabled={!dirty || saving || tooLarge || !!saveError}
                onClick={() => void persist(code)}
              >
                Save now
              </Button>
              <Button
                variant="secondary"
                disabled={locked || dirty || saving || tooLarge}
                onClick={() => run("run")}
              >
                <Play size={16} /> Run
              </Button>
              <Button
                disabled={locked || dirty || saving || tooLarge}
                onClick={() => run("submit")}
              >
                <Send size={16} /> Submit
              </Button>
            </div>
          </div>
          <CodeEditor value={code} onChange={edit} disabled={locked} />
          <div className="row between wrap">
            <h3>Test results</h3>
            {submission && (
              <StatusBadge
                status={outcomeLabel(submission)}
                tone={
                  active(submission)
                    ? "pending"
                    : submission.outcome === "error" ||
                        submission.outcome === "failed" ||
                        submission.outcome === "timeout"
                      ? "error"
                      : "success"
                }
              />
            )}
          </div>
          {pendingId && (
            <p role="status" className="notice">
              {submission?.state === "queued"
                ? "Queued for the Python runner…"
                : "Running tests. Results will update automatically…"}
            </p>
          )}
          {result?.status === "runner_unavailable" && (
            <div className="notice notice-error" role="alert">
              <strong>Runner unavailable (U13)</strong>
              <p>
                The Python runner is offline or has not been configured.
                Your code remains in the editor. Ask a workspace administrator
                to connect the runner, then retry Run or Submit.
              </p>
            </div>
          )}
          {result?.status === "timeout" && (
            <p className="notice notice-error" role="alert">
              Execution timed out. Check for excessive computation or infinite
              loops.
            </p>
          )}
          {result?.status === "error" && (
            <p className="notice notice-error" role="alert">
              The runner could not complete this request. Retry when the service
              is available.
            </p>
          )}
          <div className="test-output">
            {challenge.visible_tests.map((t) => {
              const test = result?.visible_results.find((v) => v.id === t.id);
              return (
                <div className="stack" key={t.id}>
                  <div className="list-row">
                    <span>{t.description}</span>
                    {test ? (
                      <StatusBadge
                        status={test.status}
                        tone={test.passed ? "success" : "error"}
                      />
                    ) : (
                      <small>Not run</small>
                    )}
                  </div>
                  {test && (
                    <div className="stack muted">
                      <small>
                        Inputs: <code>{JSON.stringify(test.args)}</code>
                      </small>
                      <small>
                        Expected: <code>{JSON.stringify(test.expected)}</code>
                      </small>
                      <small>
                        Actual:{" "}
                        <code>
                          {test.actual === null && test.status !== "passed"
                            ? "No output"
                            : JSON.stringify(test.actual)}
                        </code>
                      </small>
                    </div>
                  )}
                </div>
              );
            })}
            {submission?.run_kind === "submit" &&
            result &&
            ["completed", "timeout"].includes(result.status) ? (
              <p>
                <strong>Hidden tests:</strong> {result.hidden_summary.passed}{" "}
                passed · {result.hidden_summary.failed} failed
              </p>
            ) : (
              <p className="muted">
                Hidden tests run only on Submit. Their inputs and expected
                outputs stay private.
              </p>
            )}
            {submission?.run_kind === "submit" && submission.state === "completed" && (
              <div><LinkButton to="/dashboard" variant="secondary">Back to Overview</LinkButton></div>
            )}
          </div>
        </Card>
      </div>
      {dialog && (
        <Confirm
          title={
            dialog === "reset" ? "Reset code?" : "Reveal reference solution?"
          }
          message={
            dialog === "reset"
              ? "Your current edits will be replaced by the starter code."
              : "Viewing the reference is recorded as solution reviewed for this challenge. Your current draft remains available."
          }
          action={
            dialog === "reset"
              ? "Confirm reset"
              : working
                ? "Revealing…"
                : "Confirm reveal"
          }
          onClose={() => {
            if (!working) setDialog(null);
          }}
          onConfirm={() => {
            if (dialog === "reset") {
              edit(challenge.starter_code);
              setDialog(null);
            } else void reveal();
          }}
        />
      )}
    </>
  );
}

function Comparison({ challenge }: { challenge: DebugSummaryChallenge }) {
  const [tab, setTab] = useState<"original" | "mine" | "reference">("mine");
  const code =
    tab === "original"
      ? challenge.starter_code
      : tab === "mine"
        ? challenge.my_code
        : challenge.reference?.correct_code;
  return (
    <Card>
      <div className="row between wrap">
        <div>
          <h3>{challenge.title}</h3>
          <small>
            {challenge.concept_tag} · Version {challenge.version}
            {challenge.archived ? " (archived)" : ""}
          </small>
        </div>
        <StatusBadge status={categoryLabels[challenge.category]} />
      </div>
      <div className="row wrap" role="group" aria-label="Code comparison">
        <Button
          variant={tab === "original" ? "primary" : "secondary"}
          onClick={() => setTab("original")}
        >
          Original
        </Button>
        <Button
          variant={tab === "mine" ? "primary" : "secondary"}
          onClick={() => setTab("mine")}
        >
          My fix
        </Button>
        <Button
          variant={tab === "reference" ? "primary" : "secondary"}
          disabled={!challenge.reference}
          onClick={() => setTab("reference")}
        >
          {!challenge.reference && <Lock size={14} />} Reference
        </Button>
      </div>
      {code !== undefined && (
        <pre className="code-block">
          <code>{code}</code>
        </pre>
      )}
      {tab === "reference" && challenge.reference && (
        <p>{challenge.reference.explanation}</p>
      )}
      {!challenge.reference && (
        <small>
          Reference becomes available after you reveal the solution in the lab.
        </small>
      )}
      <h3>Execution history</h3>
      {challenge.history.length ? (
        challenge.history.map((s) => (
          <div className="list-row" key={s.id}>
            <span>
              <strong>{s.run_kind === "run" ? "Run" : "Submit"}</strong>
              <br />
              <small>{formatDate(s.created_at)}</small>
            </span>
            <StatusBadge status={outcomeLabel(s)} />
            {s.result && ["completed", "timeout"].includes(s.result.status) && (
              <small>
                {s.result.visible_results.filter((t) => t.passed).length}/
                {s.result.visible_results.length} visible
                {s.run_kind === "submit"
                  ? ` · ${s.result.hidden_summary.passed}/${s.result.hidden_summary.passed + s.result.hidden_summary.failed} hidden`
                  : ""}
              </small>
            )}
          </div>
        ))
      ) : (
        <p className="muted">No executions yet.</p>
      )}
    </Card>
  );
}

function Summary({ topic }: { topic: Topic }) {
  const load = useCallback(() => debugApi.summary(topic.id), [topic.id]);
  const { result, retry } = useQuizResource(load);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading debugging summary" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Summary unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const { counts, challenges } = result.data;
  const passed = counts.independent + counts.assisted;
  return (
    <>
      <PageTitle title="Debugging lab summary" detail={topic.title} />
      <Card className="hero-card">
        <div className="row between">
          <h2>
            {passed} of {challenges.length} challenges solved
          </h2>
          <CheckCircle2 size={32} />
        </div>
        <ProgressStrip
          label="Challenges solved or solution viewed"
          value={passed + counts.solution_viewed}
          total={challenges.length}
        />
        <div className="grid two">
          <p>
            <strong>{counts.independent}</strong> Independently solved
          </p>
          <p>
            <strong>{counts.assisted}</strong> Hint-assisted
          </p>
          <p>
            <strong>{counts.solution_viewed}</strong> Solution viewed
          </p>
          <p>
            <strong>{counts.incomplete}</strong> Incomplete
          </p>
        </div>
        <LinkButton to={debugPath(topic)}>Return to lab</LinkButton>
      </Card>
      <section className="section">
        <h2>Challenge history & code comparison</h2>
        {challenges.length ? (
          challenges.map((c) => <Comparison key={c.id} challenge={c} />)
        ) : (
          <Card>
            <p>No debugging activity available.</p>
          </Card>
        )}
      </section>
      <LinkButton to={`/topics/${topic.id}`} variant="secondary">
        <ArrowLeft size={16} /> Back to topic
      </LinkButton>
    </>
  );
}
