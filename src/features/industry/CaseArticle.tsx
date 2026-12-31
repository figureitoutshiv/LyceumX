import type { ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { Card, StatusBadge } from "../../components/ui";
import {
  industrySections,
  readIndustryBody,
  safeHttpUrl,
  type ArticleContent,
} from "../../services/api/industryAdapter";
import type { CaseStudy } from "../../types";

export function SafeMarkdown({ children }: { children: string }) {
  return (
    <div className="article-markdown">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        urlTransform={(url) => safeHttpUrl(url) ?? ""}
        components={{
          a: ({ href, children }) => {
            const url = safeHttpUrl(href);
            return url ? (
              <a
                href={url}
                className="text-link"
                target="_blank"
                rel="noopener noreferrer"
              >
                {children}
              </a>
            ) : (
              <span>{children}</span>
            );
          },
          img: ({ src, alt }) => {
            const url = safeHttpUrl(typeof src === "string" ? src : null);
            return url ? (
              <img
                src={url}
                alt={alt ?? ""}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span>{alt}</span>
            );
          },
          table: ({ children }) => (
            <div className="table-scroll">
              <table>{children}</table>
            </div>
          ),
          h1: ({ children }) => <h3>{children}</h3>,
          h2: ({ children }) => <h3>{children}</h3>,
        }}
      >
        {children}
      </Markdown>
    </div>
  );
}

function dateLabel(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(date);
}

/** Shared public-article presentation, also used for faculty previews without learner actions. */
export function mockArticleContent(
  study: CaseStudy,
  readMinutes: number,
): ArticleContent {
  return {
    title: study.title,
    sector: study.sector,
    evidence_type: study.kind === "Documented" ? "documented" : "illustrative",
    structured_body: {
      summary: study.summary,
      problem: study.problem,
      architecture: study.architecture,
      implementation: study.implementation,
      alternatives: study.alternatives,
      limitations: study.limitations,
      reflection: study.reflection,
      read_minutes: readMinutes,
    },
    cover_path: study.image ?? null,
    audio_path: null,
    alt_text: study.alt,
    reviewed_at: study.updated,
    sources: study.sources.map((source, position) => ({
      ...source,
      position,
      published_at: source.published_at ?? null,
      accessed_at: source.accessed_at ?? null,
    })),
  };
}

export function CaseArticle({
  study,
  action,
  read,
  reflection,
  children,
  allowLocalCover = false,
}: {
  study: ArticleContent;
  action?: ReactNode;
  read?: boolean | null;
  reflection?: ReactNode;
  children?: ReactNode;
  allowLocalCover?: boolean;
}) {
  const body = readIndustryBody(study.structured_body);
  const localCover =
    allowLocalCover &&
    study.cover_path &&
    /^data:image\/(png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/.test(
      study.cover_path,
    )
      ? study.cover_path
      : null;
  const cover = safeHttpUrl(study.cover_path) ?? localCover;
  const reviewed = dateLabel(study.reviewed_at);
  const audioPath = (study.structured_body as Record<string, unknown> | null)?.audio_path;
  const audioCoverPath = (study.structured_body as Record<string, unknown> | null)?.audio_cover_path;
  const playerCover = safeHttpUrl(typeof audioCoverPath === "string" ? audioCoverPath : null) ?? cover;
  return (
    <article className={`reader${typeof audioPath === "string" && audioPath ? " reader-with-audio" : ""}`}>
      {typeof audioPath === "string" && audioPath && <aside className="article-audio-card">
        {playerCover && <img className="article-audio-cover" src={playerCover} alt="" />}
        <small>Article audio</small><strong>{study.title}</strong>
        <audio controls preload="none" src={audioPath} aria-label={`Listen to ${study.title}`} />
      </aside>}
      <header className="stack">
        <div className="row between wrap">
          <div className="row wrap">
            <StatusBadge
              status={
                study.evidence_type === "documented"
                  ? "Documented case study"
                  : "Illustrative case study"
              }
              tone="neutral"
            />
            {typeof read === "boolean" && (
              <StatusBadge
                status={read ? "Read" : "Unread"}
                tone={read ? "success" : "neutral"}
              />
            )}
          </div>
          {action}
        </div>
        <small>
          ~{body.read_minutes} min read
          {study.sector ? ` · ${study.sector}` : ""}
          {reviewed ? ` · Last reviewed ${reviewed}` : ""}
        </small>
        <h1>{study.title || "Untitled case study"}</h1>
        {body.summary && <SafeMarkdown>{body.summary}</SafeMarkdown>}
      </header>
      {industrySections
        .filter(
          (section) =>
            section.key !== "summary" &&
            section.key !== "reflection" &&
            (body[section.key].trim() ||
              (section.key === "architecture" && cover)),
        )
        .map((section) => (
          <section key={section.key}>
            <h2>{section.label}</h2>
            <SafeMarkdown>{body[section.key]}</SafeMarkdown>
            {section.key === "architecture" && cover && (
              <img
                className="cover"
                src={cover}
                alt={study.alt_text}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            )}
          </section>
        ))}
      {(body.reflection || reflection) && (
        <Card>
          <h2>Engineering reflection</h2>
          <small>Optional · Not scored</small>
          {body.reflection && <SafeMarkdown>{body.reflection}</SafeMarkdown>}
          {reflection}
        </Card>
      )}
      {study.sources.length > 0 && (
        <section>
          <h2>Further reading</h2>
          <ol className="case-source-list">
            {[...study.sources]
              .sort((a, b) => a.position - b.position)
              .map((source, i) => {
                const url = safeHttpUrl(source.url);
                const published = dateLabel(source.published_at),
                  accessed = dateLabel(source.accessed_at);
                return (
                  <li key={`${source.url}-${i}`}>
                    <div>
                      {url ? (
                        <a
                          href={url}
                          className="text-link"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {source.title || source.url}
                        </a>
                      ) : (
                        <span>{source.title || "Untitled source"}</span>
                      )}
                    </div>
                    {(published || accessed) && (
                      <small>
                        {published && `Published ${published}`}
                        {published && accessed && " · "}
                        {accessed && `Accessed ${accessed}`}
                      </small>
                    )}
                  </li>
                );
              })}
          </ol>
        </section>
      )}
      {children}
    </article>
  );
}
