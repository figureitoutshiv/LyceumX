import { caseReadKey } from "../progress/mockOverview";
import { useCallback, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import { useMock } from "../../app/MockStateContext";
import { AsyncState, Button, Card, LinkButton } from "../../components/ui";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import { useTopic } from "../catalog/Catalog";
import { useCatalog } from "../catalog/useCatalog";
import { findCatalogTopic } from "../../services/api/catalogAdapter";
import {
  industryApi,
  type PublicCaseStudy,
} from "../../services/api/industryAdapter";
import { useQuizResource } from "../quiz/LiveQuiz";
import type { CaseStudy, Topic } from "../../types";
import { CaseArticle, mockArticleContent } from "./CaseArticle";

export const industryPath = (topic: Topic) =>
  `/learn/${topic.courseId}/${topic.slug ?? topic.id}/industry`;

export function IndustryReader() {
  return isSupabaseConfigured ? <LiveIndustryReader /> : <MockIndustryReader />;
}

function CaseNavigation({ topic }: { topic: Topic }) {
  const base = isSupabaseConfigured
    ? `/learn/${topic.courseId}/${topic.slug ?? topic.id}`
    : `/topics/${topic.id}`;
  return (
    <div className="row wrap">
      {topic.quizCount > 0 && (
        <LinkButton variant="secondary" to={`${base}/quiz`}>
          Jump to MCQ quiz <ArrowRight size={16} />
        </LinkButton>
      )}
      {topic.debugCount > 0 && (
        <LinkButton variant="secondary" to={`${base}/debug`}>
          Jump to debugging lab
        </LinkButton>
      )}
    </div>
  );
}

function MockIndustryReader() {
  const topic = useTopic();
  const { state } = useMock();
  const study = topic && state.live[topic.id]?.caseStudy;
  if (!topic) return <AsyncState title="Case study unavailable" />;
  if (!study?.title || !topic.caseMinutes)
    return <AsyncState title="Case study is being prepared" />;
  return <MockReader key={topic.id} topic={topic} study={study} />;
}

function MockReader({ topic, study }: { topic: Topic; study: CaseStudy }) {
  const { state, commit, busy } = useMock();
  const [note, setNote] = useState(
    state.user ? (state.reflections[topic.id] ?? "") : "",
  );
  const read = !!state.user && state.read.includes(topic.id);
  const mark = () => {
    const key = caseReadKey(topic);
    const readAt = new Date().toISOString();
    return commit(
      (s) => ({
        ...s,
        firstCaseReads: read || s.firstCaseReads?.[key]
          ? s.firstCaseReads
          : { ...s.firstCaseReads, [key]: readAt },
        read: read
          ? s.read.filter((id) => id !== topic.id)
          : [...new Set([...s.read, topic.id])],
      }),
      read ? "Case study marked unread." : "Case study marked as read.",
    );
  };
  return (
    <CaseArticle
      study={mockArticleContent(study, topic.caseMinutes)}
      allowLocalCover
      read={state.user ? read : null}
      action={
        state.user ? (
          <>
            <Button disabled={busy} onClick={() => void mark()}>
              <Check size={16} />
              {read ? "Mark as unread" : "Mark as read"}
            </Button>
            {read && <LinkButton to="/dashboard" variant="secondary">Back to Overview</LinkButton>}
          </>
        ) : (
          <LinkButton
            variant="secondary"
            to={`/auth/sign-in?next=${encodeURIComponent(`/topics/${topic.id}/case`)}`}
          >
            Sign in to mark as read
          </LinkButton>
        )
      }
      reflection={
        <>
          <textarea
            aria-label="Reflection note"
            placeholder="Write your reflection…"
            rows={5}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="row between wrap">
            <small>
              {state.user
                ? "Your note is saved in the mock workspace."
                : "Sign in to save a reflection."}
            </small>
            <Button
              disabled={!state.user || busy}
              onClick={() =>
                void commit(
                  (s) => ({
                    ...s,
                    reflections: { ...s.reflections, [topic.id]: note },
                  }),
                  "Reflection saved.",
                )
              }
            >
              Save reflection note
            </Button>
          </div>
        </>
      }
    >
      <CaseNavigation topic={topic} />
    </CaseArticle>
  );
}

function LiveIndustryReader() {
  const { topicId, topicSlug, courseSlug } = useParams();
  const { state, liveAuth } = useMock();
  const { result, retry } = useCatalog();
  if (result.status === "loading" || liveAuth.loading)
    return <AsyncState kind="loading" title="Loading case study" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Case study unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const topic = findCatalogTopic(
    result.data.topics.filter((t) => !courseSlug || t.courseId === courseSlug),
    topicId ?? topicSlug,
  );
  if (!topic?.caseMinutes)
    return <AsyncState title="Case study is being prepared" />;
  return (
    <PublishedReader
      key={`${topic.id}-${liveAuth.userId ?? "guest"}`}
      topic={topic}
      signedIn={!!state.user}
    />
  );
}

function PublishedReader({
  topic,
  signedIn,
}: {
  topic: Topic;
  signedIn: boolean;
}) {
  const load = useCallback(() => industryApi.getCase(topic.id), [topic.id]);
  const { result, retry } = useQuizResource(load);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading case study" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Case study unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  if (!result.data) return <AsyncState title="Case study unavailable" />;
  return (
    <LiveArticle
      key={result.data.version_id}
      topic={topic}
      article={result.data}
      signedIn={signedIn}
      reload={retry}
    />
  );
}

function LiveArticle({
  topic,
  article,
  signedIn,
  reload,
}: {
  topic: Topic;
  article: PublicCaseStudy;
  signedIn: boolean;
  reload: () => void;
}) {
  const [read, setRead] = useState(article.read ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      const saved = await industryApi.markRead(
        topic.id,
        article.version_id,
        !read,
      );
      setRead(saved.read);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Read status could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {error && (
        <Card>
          <p role="alert" className="notice notice-error">
            {error}
          </p>
          <Button variant="secondary" onClick={reload}>
            Reload article
          </Button>
        </Card>
      )}
      <CaseArticle
        study={article.case_study}
        read={signedIn ? read : null}
        action={
          signedIn ? (
            <>
              <Button disabled={busy} onClick={() => void toggle()}>
                <Check size={16} />
                {busy ? "Saving…" : read ? "Mark as unread" : "Mark as read"}
              </Button>
              {read && <LinkButton to="/dashboard" variant="secondary">Back to Overview</LinkButton>}
            </>
          ) : (
            <LinkButton
              variant="secondary"
              to={`/auth/sign-in?next=${encodeURIComponent(industryPath(topic))}`}
            >
              Sign in to mark as read
            </LinkButton>
          )
        }
      >
        <CaseNavigation topic={topic} />
      </CaseArticle>
    </>
  );
}
