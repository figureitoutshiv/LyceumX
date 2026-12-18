import { useState } from "react";
import { ArrowRight, Check, Inbox, Cpu, Route, RefreshCw } from "lucide-react";
import { useMock } from "../../app/MockStateContext";
import {
  AsyncState,
  Button,
  Card,
  LinkButton,
  PageTitle,
  StatusBadge,
} from "../../components/ui";
import { useTopic } from "../catalog/Catalog";

export function IndustryReader() {
  const topic = useTopic();
  const { state, commit, busy } = useMock();
  const [note, setNote] = useState(
    topic && state.user ? (state.reflections[topic.id] ?? "") : "",
  );
  if (!topic) return <AsyncState title="Case study unavailable" />;
  const study = state.live[topic.id]?.caseStudy;
  if (!study?.title || !topic.caseMinutes)
    return <AsyncState title="Case study is being prepared" />;
  const read = !!state.user && state.read.includes(topic.id);
  const mark = () =>
    commit(
      (s) => ({ ...s, read: [...new Set([...s.read, topic.id])] }),
      "Case study marked as read.",
    );
  return (
    <article className="reader">
      <div className="row between wrap">
        <StatusBadge
          status={read ? "Read" : "Unread"}
          tone={read ? "success" : "neutral"}
        />
        <small>
          ~{topic.caseMinutes} min read · {study.sector} · Last reviewed{" "}
          {study.updated}
        </small>
      </div>
      <PageTitle title={study.title} detail={study.summary}>
        <Button
          disabled={read || busy || !state.user}
          onClick={() => void mark()}
        >
          <Check size={16} />
          {read ? "Read" : "Mark as read"}
        </Button>
      </PageTitle>
      <StatusBadge status={`${study.kind} case study`} tone="neutral" />
      <section>
        <h2>The engineering problem</h2>
        <p>{study.problem}</p>
      </section>
      <section>
        <h2>Where the algorithm fits</h2>
        <p>{study.architecture}</p>
        {study.image ? (
          <img className="cover" src={study.image} alt={study.alt} />
        ) : (
          <Card>
            <div className="architecture">
              {[
                [Inbox, "Tokenize", "Extract features"],
                [Cpu, "Score", "Naive Bayes"],
                [Route, "Triage", "Route cases"],
                [RefreshCw, "Update", "Learn from feedback"],
              ].map(([Icon, title, desc], i) => {
                const Component = Icon as typeof Inbox;
                return (
                  <div key={i}>
                    <Component />
                    <strong>{title as string}</strong>
                    <small>{desc as string}</small>
                  </div>
                );
              })}
            </div>
            <small>{study.alt}</small>
          </Card>
        )}
      </section>
      <section>
        <h2>Why the algorithm was chosen</h2>
        <p>{study.implementation}</p>
      </section>
      <section>
        <h2>Alternatives and tradeoffs</h2>
        <p>{study.alternatives}</p>
      </section>
      <section>
        <h2>Known limitations</h2>
        <p>{study.limitations}</p>
      </section>
      <Card>
        <h2>Engineering reflection</h2>
        <small>Optional · Not scored</small>
        <p>{study.reflection}</p>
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
      </Card>
      {study.sources.length > 0 && (
        <section>
          <h2>Further reading</h2>
          {study.sources.map((source) => (
            <p key={source.url}>
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="text-link"
              >
                {source.title}
              </a>
            </p>
          ))}
        </section>
      )}
      <div className="row wrap">
        <Button
          disabled={read || busy || !state.user}
          onClick={() => void mark()}
        >
          Mark case study as read
        </Button>
        <LinkButton variant="secondary" to={`/topics/${topic.id}/quiz`}>
          Jump to MCQ quiz <ArrowRight size={16} />
        </LinkButton>
        {topic.debugCount > 0 && (
          <LinkButton variant="secondary" to={`/topics/${topic.id}/debug`}>
            Jump to debugging lab
          </LinkButton>
        )}
      </div>
    </article>
  );
}
