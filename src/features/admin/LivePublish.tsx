import { useCallback, useRef, useState } from "react";
import { preferredTimezone } from "../../lib/preferences";
import { useParams } from "react-router-dom";
import {
  BookOpen,
  ClipboardList,
  Code2,
  Eye,
  Lock,
  CheckCircle2,
} from "lucide-react";
import {
  AsyncState,
  Button,
  Card,
  Confirm,
  FormField,
  LinkButton,
  PageTitle,
  StatusBadge,
} from "../../components/ui";
import { quizApi } from "../../services/api/quizAdapter";
import {
  activityLabels,
  industryApi,
  publishActivities,
  safeHttpUrl,
  type ActivityReadiness,
  type PublishActivity,
  type PublishReadiness,
  type PublishResult,
  type ReleaseAlignment,
  type VersionReadiness,
} from "../../services/api/industryAdapter";
import { useQuizResource } from "../quiz/LiveQuiz";
import { CaseArticle, SafeMarkdown } from "../industry/CaseArticle";
import { LessonPanel, readLesson } from "../catalog/Lesson";

export function LivePublish() {
  const { topicId } = useParams();
  const { result, retry } = useQuizResource(quizApi.adminTopics);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading topic" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Topic unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const topic = result.data.find((t) => t.id === topicId || t.slug === topicId);
  if (!topic) return <AsyncState title="Topic unavailable" />;
  return <PublishLoader key={topic.id} topicId={topic.id} />;
}

function PublishLoader({ topicId }: { topicId: string }) {
  const load = useCallback(() => industryApi.readiness(topicId), [topicId]);
  const { result, retry } = useQuizResource(load);
  const [published, setPublished] = useState<PublishResult | null>(null);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Checking publication readiness" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Publication readiness unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  return (
    <PublishPanel
      report={result.data}
      published={published}
      onPublish={(release) => {
        setPublished(release);
        retry();
      }}
      reload={retry}
    />
  );
}

function Issues({
  errors,
  warnings,
}: {
  errors: string[];
  warnings: string[];
}) {
  return (
    <>
      {errors.length > 0 && (
        <div className="notice notice-error">
          <strong>Blocking errors</strong>
          <ul>
            {errors.map((issue, i) => (
              <li key={i}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="notice">
          <strong>Warnings</strong>
          <ul>
            {warnings.map((issue, i) => (
              <li key={i}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function versionLabel(version: VersionReadiness | null) {
  if (!version) return "None";
  return `v${version.version_no} · ${version.item_count} ${version.item_count === 1 ? "item" : "items"}`;
}

function ActivityCheck({
  activity,
  selected,
  busy,
  onToggle,
}: {
  activity: ActivityReadiness;
  selected: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="readiness-item">
      <div className="row between wrap">
        <label className="row">
          <input
            type="checkbox"
            checked={selected}
            disabled={!activity.ready || busy}
            onChange={onToggle}
          />
          <strong>{activityLabels[activity.type]}</strong>
        </label>
        <StatusBadge
          status={
            activity.ready
              ? activity.draft
                ? "Ready to publish"
                : "Live ready"
              : "Blocked"
          }
          tone={activity.ready ? "success" : "error"}
        />
      </div>
      <div className="grid two">
        <div>
          <small>Draft</small>
          <p>{versionLabel(activity.draft)}</p>
        </div>
        <div>
          <small>Live</small>
          <p>{versionLabel(activity.live)}</p>
        </div>
      </div>
      {!selected && activity.live && (
        <small>Current live version will remain available.</small>
      )}
      <Issues errors={activity.blocking_errors} warnings={activity.warnings} />
    </div>
  );
}

function Concepts({ label, items }: { label: string; items: string[] }) {
  return (
    <div className="stack">
      <small>{label}</small>
      <div className="row wrap">
        {items.length ? (
          items.map((item) => (
            <span key={item} className="badge badge-neutral">
              {item}
            </span>
          ))
        ) : (
          <small className="muted">None in this release</small>
        )}
      </div>
    </div>
  );
}

function ReleaseReview({
  alignment,
  note,
  busy,
  error,
  onNote,
  onAcknowledge,
}: {
  alignment?: ReleaseAlignment;
  note: string;
  busy: boolean;
  error: string;
  onNote: (note: string) => void;
  onAcknowledge: () => void;
}) {
  if (!alignment) return null;
  const objectives = Array.isArray(alignment.objectives)
    ? alignment.objectives.filter((v): v is string => typeof v === "string")
    : [];
  return (
    <Card>
      <h2>Combined release review</h2>
      <div className="stack">
        <div>
          <small>Topic metadata</small>
          <h3>{alignment.metadata_title ?? alignment.topic_slug}</h3>
          {alignment.metadata_summary && (
            <p className="muted">{alignment.metadata_summary}</p>
          )}
        </div>
        {objectives.length > 0 && (
          <div>
            <small>Learning objectives</small>
            <ul>
              {objectives.map((objective, i) => (
                <li key={i}>{objective}</li>
              ))}
            </ul>
          </div>
        )}
        <Concepts label="Quiz concepts" items={alignment.quiz_concepts} />
        <Concepts
          label="Debugging concepts"
          items={alignment.debug_concepts}
        />
        <div>
          <small>Industry case</small>
          <p>{alignment.case_title ?? "None in this release"}</p>
        </div>
      </div>
      {alignment.warnings.length > 0 && (
        <div className="notice">
          <strong>Review warnings</strong>
          <ul>
            {alignment.warnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      {alignment.requires_acknowledgement &&
        (alignment.acknowledged ? (
          <p className="notice notice-success">
            Subject change acknowledged
            {alignment.acknowledged_at
              ? ` ${new Date(alignment.acknowledged_at).toLocaleString(undefined, { timeZone: preferredTimezone() })}`
              : ""}
            .
          </p>
        ) : (
          <div className="notice">
            <strong>Acknowledgement required</strong>
            <p>
              The topic subject changed while earlier activities remain live.
              Compare this combined preview with each activity, then record a
              short review note.
            </p>
            <FormField
              label="Review note"
              hint="Stored with the release event. Do not include learner data."
            >
              <input
                value={note}
                maxLength={2000}
                placeholder="e.g. Quiz, debugging and case all cover Naive Bayes."
                onChange={(e) => onNote(e.target.value)}
              />
            </FormField>
            <Button
              variant="secondary"
              disabled={busy || note.trim().length === 0}
              onClick={onAcknowledge}
            >
              {busy ? "Recording…" : "Acknowledge review"}
            </Button>
            {error && <p className="notice notice-error">{error}</p>}
          </div>
        ))}
    </Card>
  );
}

function PublishPanel({
  report,
  published,
  onPublish,
  reload,
}: {
  report: PublishReadiness;
  published: PublishResult | null;
  onPublish: (release: PublishResult) => void;
  reload: () => void;
}) {
  const readyDrafts = report.activities
    .filter((a) => a.ready && a.draft)
    .map((a) => a.type);
  const [selected, setSelected] = useState<PublishActivity[]>(
    readyDrafts.length
      ? readyDrafts
      : report.activities.filter((a) => a.ready).map((a) => a.type),
  );
  const [audience, setAudience] = useState<"guest" | "student">("student");
  const [pane, setPane] = useState<"topic" | PublishActivity>("topic");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [ackNote, setAckNote] = useState("");
  const [ackBusy, setAckBusy] = useState(false);
  const [ackError, setAckError] = useState("");
  const request = useRef<{ id: string; selection: string } | null>(null);
  const lock = useRef(false);
  const metadata = report.metadata.candidate;
  const alignment = report.alignment;
  const acknowledgementSatisfied =
    !alignment?.requires_acknowledgement || alignment.acknowledged;
  const canPublish =
    report.can_publish &&
    acknowledgementSatisfied &&
    selected.length > 0 &&
    selected.every((type) =>
      report.activities.some((a) => a.type === type && a.ready),
    );
  const acknowledge = async () => {
    if (ackBusy) return;
    setAckBusy(true);
    setAckError("");
    try {
      await industryApi.acknowledge(report.topic_id, ackNote.trim());
      setAckNote("");
      reload();
    } catch (e) {
      setAckError(
        e instanceof Error ? e.message : "The review could not be recorded.",
      );
    } finally {
      setAckBusy(false);
    }
  };
  const toggle = (type: PublishActivity) => {
    setSelected((previous) =>
      previous.includes(type)
        ? previous.filter((t) => t !== type)
        : [...previous, type],
    );
    request.current = null;
    setError("");
  };
  const publish = async () => {
    if (lock.current || !canPublish) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const selection = [...selected].sort();
    const signature = selection.join(",");
    const current =
      request.current?.selection === signature
        ? request.current
        : { id: crypto.randomUUID(), selection: signature };
    request.current = current;
    try {
      const release = await industryApi.publish(
        report.topic_id,
        current.id,
        selection,
      );
      setConfirm(false);
      onPublish(release);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Publication failed. Retry the same release request.",
      );
      setConfirm(false);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const activeVersion = (type: PublishActivity) => {
    const activity = report.activities.find((a) => a.type === type);
    return selected.includes(type)
      ? (activity?.draft ?? activity?.live ?? null)
      : (activity?.live ?? null);
  };
  const quiz = activeVersion("quiz"),
    debug = activeVersion("debug"),
    industry = activeVersion("industry");
  const resultPromoted =
    published?.activities.filter((a) => a.promoted).length ?? 0;
  const objectiveList = Array.isArray(metadata?.objectives)
    ? metadata.objectives.filter((v): v is string => typeof v === "string")
    : [];
  return (
    <>
      <div className="row wrap">
        <LinkButton to="/admin/topics" variant="ghost">
          Back to topics
        </LinkButton>
        <LinkButton
          to={`/admin/topics/${report.topic_id}/edit?step=mcq`}
          variant="secondary"
        >
          MCQs
        </LinkButton>
        <LinkButton
          to={`/admin/topics/${report.topic_id}/edit?step=debug`}
          variant="secondary"
        >
          Debugging
        </LinkButton>
        <LinkButton
          to={`/admin/topics/${report.topic_id}/edit?step=industry`}
          variant="secondary"
        >
          Industry
        </LinkButton>
      </div>
      <PageTitle
        title={`${metadata?.title ?? report.topic_slug} · Preview & publish`}
        detail="Review release readiness, choose activities to publish, and preview the student experience."
      >
        <Button variant="secondary" disabled={busy} onClick={reload}>
          Refresh readiness
        </Button>
        <Button disabled={!canPublish || busy} onClick={() => setConfirm(true)}>
          {busy ? "Publishing…" : "Publish release"}
        </Button>
      </PageTitle>
      {published && (
        <div className="notice notice-success" role="status">
          <div className="row wrap">
            <CheckCircle2 size={18} />
            <strong>Release published.</strong>
          </div>
          <p>
            {resultPromoted}{" "}
            {resultPromoted === 1 ? "activity promoted" : "activities promoted"}
            ; {published.activities.length - resultPromoted} selected live
            activities retained. Metadata and release history are saved.
          </p>
        </div>
      )}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{" "}
          {canPublish && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              Retry publish
            </Button>
          )}
        </p>
      )}
      <div className="grid detail-grid">
        <Card>
          <div className="row between wrap">
            <h2 className="row">
              <Eye size={20} /> Audience preview
            </h2>
            <div
              className="row wrap"
              role="group"
              aria-label="Preview audience"
            >
              <Button
                variant={audience === "guest" ? "primary" : "secondary"}
                onClick={() => setAudience("guest")}
              >
                Guest
              </Button>
              <Button
                variant={audience === "student" ? "primary" : "secondary"}
                onClick={() => setAudience("student")}
              >
                Student
              </Button>
            </div>
          </div>
          <p className="muted">
            Preview mode · No learning statistics or attempts are recorded.
          </p>
          <div
            className="row wrap tabs"
            role="group"
            aria-label="Activity preview"
          >
            {(["topic", ...publishActivities] as const).map((tab) => (
              <Button
                key={tab}
                variant={pane === tab ? "primary" : "secondary"}
                onClick={() => setPane(tab)}
              >
                {tab === "topic" ? "Topic" : activityLabels[tab]}
              </Button>
            ))}
          </div>
          {pane === "topic" ? (
            metadata ? (
              <div className="stack">
                <small>
                  {report.course_title} · {report.module_title}
                </small>
                <h2>{metadata.title}</h2>
                <SafeMarkdown>{metadata.summary}</SafeMarkdown>
                {objectiveList.length > 0 && (
                  <>
                    <h3>Learning objectives</h3>
                    <ul>
                      {objectiveList.map((objective, i) => (
                        <li key={i}>{objective}</li>
                      ))}
                    </ul>
                  </>
                )}
                {safeHttpUrl(metadata.video_url) && (
                  <p>
                    <a
                      className="text-link"
                      href={safeHttpUrl(metadata.video_url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Lecture video
                    </a>
                  </p>
                )}
                <div className="grid three">
                  <Card>
                    <ClipboardList />
                    <strong>{quiz?.item_count ?? 0} MCQs</strong>
                    <small>
                      {quiz ? `v${quiz.version_no}` : "Unavailable"}
                    </small>
                  </Card>
                  <Card>
                    <Code2 />
                    <strong>{debug?.item_count ?? 0} challenges</strong>
                    <small>
                      {audience === "guest"
                        ? "Sign in required"
                        : debug
                          ? `v${debug.version_no}`
                          : "Unavailable"}
                    </small>
                  </Card>
                  <Card>
                    <BookOpen />
                    <strong>Industry</strong>
                    <small>
                      {industry?.preview.case_study?.title ?? "Unavailable"}
                    </small>
                  </Card>
                </div>
                <LessonPanel
                  lesson={readLesson(metadata.lesson)}
                  objectives={objectiveList}
                />
              </div>
            ) : (
              <AsyncState title="Topic metadata incomplete" />
            )
          ) : null}
          {pane === "quiz" && (
            <QuizPreview version={quiz} guest={audience === "guest"} />
          )}
          {pane === "debug" && (
            <DebugPreview version={debug} guest={audience === "guest"} />
          )}
          {pane === "industry" &&
            (industry?.preview.case_study ? (
              <CaseArticle
                study={industry.preview.case_study}
                action={
                  <Button variant="secondary" disabled>
                    {audience === "guest"
                      ? "Sign in to mark as read"
                      : "Mark as read"}
                  </Button>
                }
              />
            ) : (
              <AsyncState title="No case study in this release" />
            ))}
        </Card>
        <div className="stack">
          <Card>
            <h2>Metadata readiness</h2>
            <div className="row between wrap">
              <StatusBadge
                status={
                  report.metadata.valid ? "Metadata ready" : "Metadata blocked"
                }
                tone={report.metadata.valid ? "success" : "error"}
              />
              <small>
                Live{" "}
                {report.metadata.live
                  ? `v${report.metadata.live.version_no}`
                  : "None"}{" "}
                · Draft{" "}
                {report.metadata.draft
                  ? `v${report.metadata.draft.version_no}`
                  : "None"}
              </small>
            </div>
            <Issues
              errors={report.metadata.blocking_errors}
              warnings={report.metadata.warnings}
            />
          </Card>
          <ReleaseReview
            alignment={alignment}
            note={ackNote}
            busy={ackBusy}
            error={ackError}
            onNote={setAckNote}
            onAcknowledge={() => void acknowledge()}
          />
          {!alignment && (
            <Card>
              <h2>Combined release review</h2>
              <p className="muted">
                This deployment does not provide the combined release review
                yet. Apply the latest Supabase migrations to enable it.
                Readiness checks and activity previews above still work.
              </p>
            </Card>
          )}
          <Card>
            <h2>Release selection</h2>
            <p className="muted">
              Select at least one ready activity. Unselected published versions
              remain live.
            </p>
            {report.activities.map((activity) => (
              <ActivityCheck
                key={activity.type}
                activity={activity}
                selected={selected.includes(activity.type)}
                busy={busy}
                onToggle={() => toggle(activity.type)}
              />
            ))}
          </Card>
          {report.topic_status === "published" && (
            <LinkButton to={`/topics/${report.topic_id}`} variant="secondary">
              Open live topic
            </LinkButton>
          )}
        </div>
      </div>
      {confirm && (
        <Confirm
          title="Publish selected activities?"
          message={`${selected.map((type) => activityLabels[type]).join(", ")} and the validated topic metadata will be published together. Existing attempts retain their original activity versions.${alignment?.requires_acknowledgement ? " Your reviewed acknowledgement is recorded with this release." : ""}`}
          action={busy ? "Publishing…" : "Confirm & publish"}
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
          onConfirm={() => void publish()}
        />
      )}
    </>
  );
}

function QuizPreview({
  version,
  guest,
}: {
  version: VersionReadiness | null;
  guest: boolean;
}) {
  const questions = version?.preview.questions ?? [];
  if (!questions.length) return <AsyncState title="No quiz in this release" />;
  const visible = guest ? questions.slice(0, 3) : questions;
  return (
    <div className="stack">
      <h3>
        {guest ? "Guest quiz sample" : "Student quiz"} · {visible.length}{" "}
        questions
      </h3>
      {visible.map((q, i) => (
        <Card key={q.id}>
          <small>
            Question {i + 1} · {q.concept_tag}
          </small>
          <h3>{q.question}</h3>
          {q.code_snippet && (
            <pre className="code-block">
              <code>{q.code_snippet}</code>
            </pre>
          )}
          <div className="stack">
            {q.options.map((option, j) => (
              <label className="answer" key={j}>
                <input
                  type={
                    q.question_type === "multiple_select" ? "checkbox" : "radio"
                  }
                  name={`preview-${q.id}`}
                  disabled
                />
                <span>
                  {String.fromCharCode(65 + j)}.{" "}
                  {typeof option === "string" ? option : JSON.stringify(option)}
                </span>
              </label>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

function DebugPreview({
  version,
  guest,
}: {
  version: VersionReadiness | null;
  guest: boolean;
}) {
  const challenges = version?.preview.challenges ?? [];
  if (!challenges.length)
    return <AsyncState title="No debugging activity in this release" />;
  if (guest)
    return (
      <Card className="empty">
        <Lock size={28} />
        <h3>Sign in to access the debugging lab</h3>
        <p>
          {challenges.length} Python challenges are available to signed-in
          learners.
        </p>
      </Card>
    );
  return (
    <div className="stack">
      <h3>Student debugging lab · {challenges.length} challenges</h3>
      {challenges.map((c) => (
        <Card key={c.id}>
          <small>
            {c.concept_tag} · {c.difficulty}
          </small>
          <h3>{c.title}</h3>
          <p>{c.description}</p>
          <pre className="code-block">
            <code>{c.starter_code}</code>
          </pre>
          <small>
            {c.visible_test_count} visible tests · {c.hint_count} locked hints
          </small>
          <div className="row wrap">
            <Button variant="secondary" disabled>
              Run
            </Button>
            <Button disabled>Submit</Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
