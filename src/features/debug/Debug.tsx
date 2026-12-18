import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Play,
  RotateCcw,
  Send,
  CheckCircle2,
  XCircle,
  Lock,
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
} from "../../components/ui";
import { simulateDebug } from "../../services/api";
import { useTopic } from "../catalog/Catalog";
import type { Challenge, DebugWork } from "../../types";

const blankWork = (challenge: Challenge): DebugWork => ({
  code: challenge.starter,
  hints: 0,
  assisted: false,
  passed: 0,
  submitted: false,
});
function CodeEditor({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  return (
    <div className="code-editor">
      <div className="line-numbers" ref={gutter} aria-hidden="true">
        {value.split("\n").map((_, i) => (
          <div key={i}>{String(i + 1).padStart(2, "0")}</div>
        ))}
      </div>
      <textarea
        ref={textarea}
        aria-label="Python code editor"
        spellCheck={false}
        value={value}
        readOnly={disabled}
        onScroll={(e) => {
          if (gutter.current)
            gutter.current.scrollTop = e.currentTarget.scrollTop;
        }}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            const input = e.currentTarget;
            const start = input.selectionStart;
            onChange(
              value.slice(0, start) + "    " + value.slice(input.selectionEnd),
            );
            requestAnimationFrame(() =>
              textarea.current?.setSelectionRange(start + 4, start + 4),
            );
          } else if (e.key === "Enter") {
            const input = e.currentTarget;
            const start = input.selectionStart;
            const line = value.slice(0, start).split("\n").at(-1) ?? "";
            const spaces = line.match(/^\s*/)?.[0] ?? "";
            const indent =
              spaces + (line.trimEnd().endsWith(":") ? "    " : "");
            e.preventDefault();
            onChange(
              value.slice(0, start) +
                "\n" +
                indent +
                value.slice(input.selectionEnd),
            );
            requestAnimationFrame(() =>
              textarea.current?.setSelectionRange(
                start + 1 + indent.length,
                start + 1 + indent.length,
              ),
            );
          }
        }}
      />
    </div>
  );
}
export function DebugLab() {
  const topic = useTopic();
  const { state, update, commit, busy } = useMock();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<"reset" | "reveal" | null>(null);
  const [tab, setTab] = useState<"tests" | "output">("tests");
  if (!topic) return <AsyncState title="Lab unavailable" />;
  if (!state.user)
    return (
      <Card className="empty">
        <Lock />
        <h2>Sign in to start debugging</h2>
        <p>Your code, hints and progress will be saved to this workspace.</p>
        <LinkButton to={`/auth/sign-in?next=/topics/${topic.id}/debug`}>
          Sign in
        </LinkButton>
      </Card>
    );
  const challenges = state.live[topic.id]?.challenges ?? [];
  const index = Math.max(
    0,
    challenges.findIndex((c) => c.id === params.get("challenge")),
  );
  const challenge = challenges[index];
  if (!challenge)
    return <AsyncState title="No debugging challenges published" />;
  const work = state.debug[topic.id]?.[challenge.id] ?? blankWork(challenge);
  const ran = work.ran || work.submitted;
  const patch = (next: DebugWork) =>
    update((s) => ({
      ...s,
      debug: {
        ...s.debug,
        [topic.id]: { ...s.debug[topic.id], [challenge.id]: next },
      },
    }));
  const run = async (submitted: boolean) => {
    const result = simulateDebug(challenge, work.code, submitted, work);
    await commit(
      (s) => ({
        ...s,
        review:
          result.submitted && result.passed === challenge.tests.length
            ? s.review.filter(
                (item) =>
                  item.activity !== "debug" ||
                  item.topicId !== topic.id ||
                  item.itemId !== challenge.id,
              )
            : s.review,
        debug: {
          ...s.debug,
          [topic.id]: { ...s.debug[topic.id], [challenge.id]: result },
        },
      }),
      submitted ? "Mock submission recorded." : "Mock checks complete.",
    );
  };
  const move = (next: number) => {
    setParams({ challenge: challenges[next].id });
    setTab("tests");
  };
  const visible = work.submitted ? challenge.tests.length : 2;
  return (
    <>
      <div className="row between wrap">
        <small>
          Challenge {index + 1} of {challenges.length} · {topic.title}
        </small>
        <div className="row">
          <StatusBadge status="Saved" tone="success" />
          <LinkButton to={`/topics/${topic.id}`} variant="secondary">
            Save & exit
          </LinkButton>
        </div>
      </div>
      <div className="grid lab-grid">
        <div className="stack">
          <Card>
            <StatusBadge status="Intermediate" tone="neutral" />
            <h1>{challenge.title}</h1>
            <p>{challenge.description}</p>
            <h3>Expected behavior</h3>
            <p>{challenge.expected}</p>
            <small>Python 3.11 · Standard library · Simulated checks</small>
          </Card>
          <Card>
            <div className="row between">
              <h3>Progressive hints</h3>
              <small>
                {work.hints} of {challenge.hints.length} revealed
              </small>
            </div>
            {challenge.hints.map((hint, i) => (
              <div key={hint} className="hint">
                {work.hints > i ? (
                  <p>{hint}</p>
                ) : (
                  <Button
                    variant="secondary"
                    className="full"
                    disabled={work.hints < i}
                    onClick={() =>
                      patch({ ...work, hints: i + 1, assisted: true })
                    }
                  >
                    {work.hints < i ? <Lock size={16} /> : null} Reveal hint{" "}
                    {i + 1}
                  </Button>
                )}
              </div>
            ))}
            <Button variant="ghost" onClick={() => setDialog("reveal")}>
              Reveal reference solution
            </Button>
            {work.assisted && <StatusBadge status="Assisted" />}
          </Card>
          <div className="row between">
            <Button
              variant="secondary"
              disabled={index === 0}
              onClick={() => move(index - 1)}
            >
              <ArrowLeft size={16} /> Previous
            </Button>
            <Button
              onClick={() =>
                index === challenges.length - 1
                  ? navigate(`/topics/${topic.id}/debug/summary`)
                  : move(index + 1)
              }
            >
              {index === challenges.length - 1
                ? "View summary"
                : "Next challenge"}{" "}
              <ArrowRight size={16} />
            </Button>
          </div>
        </div>
        <Card className="editor-card">
          <div className="editor-toolbar row between wrap">
            <span className="mono">naive_bayes_debug.py</span>
            <div className="row wrap">
              <Button variant="ghost" onClick={() => setDialog("reset")}>
                <RotateCcw size={15} /> Reset
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void run(false)}
              >
                <Play size={15} /> Run
              </Button>
              <Button disabled={busy} onClick={() => void run(true)}>
                <Send size={15} /> Submit
              </Button>
            </div>
          </div>
          <CodeEditor
            value={work.code}
            disabled={busy}
            onChange={(code) => {
              patch({ ...work, code, submitted: false, passed: 0, ran: false });
            }}
          />
          <div className="row tabs">
            <Button
              variant={tab === "tests" ? "primary" : "ghost"}
              onClick={() => setTab("tests")}
            >
              Tests
            </Button>
            <Button
              variant={tab === "output" ? "primary" : "ghost"}
              onClick={() => setTab("output")}
            >
              Output
            </Button>
            <small>
              {ran ? `${work.passed} / ${visible} passed` : "Ready to run"}
            </small>
          </div>
          <div className="test-output">
            {tab === "tests" ? (
              <>
                {challenge.tests.slice(0, visible).map((name, i) => (
                  <div className="list-row" key={name}>
                    <span>{name}</span>
                    {ran ? (
                      <StatusBadge
                        status={i < work.passed ? "Passed" : "Failed"}
                      />
                    ) : (
                      <small>Not run</small>
                    )}
                  </div>
                ))}
                {!work.submitted && (
                  <p className="muted">
                    Hidden suite: {challenge.tests.length - 2} mock edge-case
                    checks run on Submit.
                  </p>
                )}
              </>
            ) : (
              <pre>
                {ran
                  ? `Mock verification (${visible} checks)\n${challenge.tests
                      .slice(0, visible)
                      .map(
                        (name, i) =>
                          `[${i < work.passed ? "PASS" : "FAIL"}] ${name}`,
                      )
                      .join(
                        "\n",
                      )}\n\nResults are simulated using expected code patterns.`
                  : "Run or submit code to see simulated output."}
              </pre>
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
              : "This marks the challenge as assisted and replaces the editor with the reference code."
          }
          action={dialog === "reset" ? "Confirm reset" : "Confirm reveal"}
          onClose={() => setDialog(null)}
          onConfirm={() => {
            patch(
              dialog === "reset"
                ? {
                    ...work,
                    code: challenge.starter,
                    passed: 0,
                    submitted: false,
                    ran: false,
                  }
                : {
                    ...work,
                    code: challenge.solution,
                    assisted: true,
                    hints: challenge.hints.length,
                    passed: 0,
                    submitted: false,
                    ran: false,
                  },
            );
            setDialog(null);
          }}
        />
      )}
    </>
  );
}
export function DebugSummary() {
  const topic = useTopic();
  const { state, commit, busy } = useMock();
  const [expanded, setExpanded] = useState<string[]>([]);
  if (!topic) return <AsyncState title="Summary unavailable" />;
  if (!state.user)
    return <AsyncState title="Sign in to view your lab summary" />;
  const challenges = state.live[topic.id]?.challenges ?? [];
  const work = state.debug[topic.id] ?? {};
  const solved = challenges.filter(
    (c) => work[c.id]?.submitted && work[c.id].passed === c.tests.length,
  );
  const missed = challenges.filter(
    (c) =>
      work[c.id]?.submitted && (!solved.includes(c) || work[c.id].assisted),
  );
  const addReview = () =>
    commit(
      (s) => ({
        ...s,
        review: [
          ...s.review.filter(
            (i) =>
              i.activity !== "debug" ||
              i.topicId !== topic.id ||
              !missed.some((c) => c.id === i.itemId),
          ),
          ...missed.map((c) => ({
            id: `${topic.id}-${c.id}`,
            topicId: topic.id,
            activity: "debug" as const,
            itemId: c.id,
            title: c.title,
            concept: c.concept,
            due: new Date().toISOString().slice(0, 10),
          })),
        ],
      }),
      "Challenges added to Review.",
    );
  return (
    <>
      <PageTitle title="Debugging lab summary" detail={topic.title} />
      <Card className="hero-card">
        <h2>
          {solved.length} of {challenges.length} challenges passed
        </h2>
        <ProgressStrip
          label="Completed checks"
          value={solved.length}
          total={challenges.length}
        />
        <div className="row wrap">
          <span className="row">
            <CheckCircle2 size={18} />
            {solved.filter((c) => !work[c.id].assisted).length} independent
          </span>
          <span className="row">
            <XCircle size={18} />
            {challenges.length - solved.length} remaining
          </span>
        </div>
        <Button
          variant="secondary"
          disabled={busy || !missed.length}
          onClick={() => void addReview()}
        >
          Add {missed.length} challenges to Review
        </Button>
      </Card>
      <section className="section">
        <h2>Challenge breakdown & code comparison</h2>
        {challenges.map((c) => (
          <Card key={c.id}>
            <div className="row between wrap">
              <h3>{c.title}</h3>
              <StatusBadge
                status={
                  solved.includes(c)
                    ? work[c.id].assisted
                      ? "Assisted"
                      : "Passed"
                    : work[c.id]?.submitted
                      ? "Failed"
                      : "Not submitted"
                }
              />
              <Button
                variant="secondary"
                onClick={() =>
                  setExpanded((list) =>
                    list.includes(c.id)
                      ? list.filter((id) => id !== c.id)
                      : [...list, c.id],
                  )
                }
              >
                {expanded.includes(c.id) ? "Hide comparison" : "Compare code"}
              </Button>
            </div>
            {expanded.includes(c.id) && (
              <div className="grid two">
                <div>
                  <small>Your code</small>
                  <pre>{work[c.id]?.code ?? c.starter}</pre>
                </div>
                <div>
                  <small>Reference solution</small>
                  <pre>{c.solution}</pre>
                </div>
              </div>
            )}
          </Card>
        ))}
      </section>
      <div className="row">
        <LinkButton to={`/topics/${topic.id}/debug`}>Return to lab</LinkButton>
        <LinkButton to={`/topics/${topic.id}`} variant="secondary">
          Back to topic
        </LinkButton>
      </div>
    </>
  );
}
