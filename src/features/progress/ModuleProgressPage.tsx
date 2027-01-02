import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Search } from "lucide-react";
import { AsyncState, Button, Card, LinkButton, PageTitle } from "../../components/ui";
import { useMock } from "../../app/MockStateContext";
import {
  progressAdapter,
  type ModuleMasteryData,
} from "../../services/api/progressAdapter";
import { LEVEL_LABELS } from "./masteryConfig";
import { getMockModuleMastery } from "./mockMastery";
import {
  LevelMiniBars,
  LevelProgressBar,
  PendingCriteriaNotice,
  WeightedBreakdownStrip,
  ZoneBadge,
} from "./MasteryPrimitives";
import "./mastery.css";

export function ModuleProgressView({ data }: { data: ModuleMasteryData }) {
  const topicsDone = data.topics.filter((t) => t.is_done).length;
  const [topicQuery, setTopicQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const normalizedQuery = submittedQuery.toLocaleLowerCase();
  const selectedTopic = normalizedQuery
    ? data.topics.find((topic) =>
        topic.title.toLocaleLowerCase().includes(normalizedQuery) ||
        topic.slug.replace(/-/g, " ").toLocaleLowerCase().includes(normalizedQuery),
      )
    : data.topics[0];

  useEffect(() => {
    setTopicQuery("");
    setSubmittedQuery("");
  }, [data.module_id]);

  const handleTopicSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedQuery(topicQuery.trim());
  };

  return (
    <div className="mastery-page">
      <nav className="mastery-breadcrumbs" aria-label="Breadcrumb">
        <Link to="/progress">Progress</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/progress/courses/${data.course_id}`}>{data.course_title}</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{data.title}</span>
      </nav>

      <PageTitle
        title={data.title}
        detail={`${topicsDone} / ${data.topics.length} topics DONE · Module-wise breakdown and weighted score.`}
      />

      <section className="module-progress-columns" aria-label="Module breakdown and topic search">
        <Card className={`module-breakdown-card zone-${data.zone}`}>
          <header className="module-breakdown-header">
            <div className="module-breakdown-heading">
              <h2>Module Breakdown</h2>
              <p className="muted">Level completion and weighted activity score</p>
            </div>
            <div className="module-breakdown-score" aria-live="polite">
              <ZoneBadge zone={data.zone} hasPendingConfig={data.has_pending_config} compact />
              <div className="module-breakdown-score-value">
                <strong>{data.score.toFixed(1)}</strong>
                <span> / 100</span>
              </div>
              <span className="mastery-score-percent">{data.percentage}%</span>
            </div>
          </header>

          <div className="module-breakdown-levels">
            {data.level_bars.map((bar) => (
              <LevelProgressBar
                key={bar.level}
                label={LEVEL_LABELS[bar.level]}
                completed={bar.completed}
                minRequired={bar.min_required}
                percentage={bar.percentage}
                zone={bar.zone}
              />
            ))}
          </div>

          <WeightedBreakdownStrip items={data.activity_scores} />
          {data.has_pending_config && <PendingCriteriaNotice />}
        </Card>

        <div className="module-topic-column">
          <form className="module-topic-search" onSubmit={handleTopicSearch} role="search">
            <label className="sr-only" htmlFor="module-topic-search-input">Search topic</label>
            <div className="module-topic-search-field">
              <Search size={16} aria-hidden="true" />
              <input
                id="module-topic-search-input"
                type="search"
                placeholder="Search topic"
                value={topicQuery}
                onChange={(event) => setTopicQuery(event.target.value)}
                autoComplete="off"
              />
            </div>
            <Button type="submit" className="module-topic-search-button">Search</Button>
          </form>

          {selectedTopic ? (
            <Card className={`module-topic-card zone-${selectedTopic.zone}`}>
              <header className="module-topic-card-header">
                <div className="module-topic-card-title">
                  <div className="module-topic-card-title-line">
                    <h2>{selectedTopic.title}</h2>
                    <ZoneBadge
                      zone={selectedTopic.zone}
                      isDone={selectedTopic.is_done}
                      hasPendingConfig={selectedTopic.has_pending_config}
                      compact
                    />
                  </div>
                  <p className="muted">
                    Topics in {data.title} · {data.topics.length} {data.topics.length === 1 ? "topic" : "topics"}
                  </p>
                </div>
                <strong className="module-topic-percent">{selectedTopic.percentage}%</strong>
              </header>

              <div className="module-topic-progress">
                <div
                  className="mastery-bar-track"
                  role="progressbar"
                  aria-label={`${selectedTopic.title}: ${selectedTopic.percentage}%`}
                  aria-valuenow={selectedTopic.percentage}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="mastery-bar-fill"
                    style={{ width: `${Math.min(100, Math.max(0, selectedTopic.percentage))}%` }}
                  />
                </div>
                <LevelMiniBars bars={selectedTopic.level_bars} />
                <small className="muted">
                  {selectedTopic.completed_activities} / {selectedTopic.total_activities} configured activities met minimum criteria
                </small>
              </div>

              <footer className="module-topic-card-footer">
                <Link className="text-link" to={`/topics/${selectedTopic.topic_id}`}>Open topic</Link>
                <LinkButton
                  to={`/progress/courses/${data.course_id}/modules/${data.module_id}/topics/${selectedTopic.topic_id}`}
                >
                  Topic breakdown <ArrowRight size={15} />
                </LinkButton>
              </footer>
            </Card>
          ) : (
            <Card className="module-topic-empty" role="status">
              {data.topics.length === 0
                ? "No topics are available in this module yet."
                : `No topic matched “${submittedQuery}”. Try another search.`}
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}

export function LiveModuleMasteryProgress() {
  const { courseId = "", moduleId = "" } = useParams();
  const [data, setData] = useState<ModuleMasteryData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await progressAdapter.moduleMastery(courseId, moduleId));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load module progress.");
    } finally {
      setLoading(false);
    }
  }, [courseId, moduleId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <AsyncState kind="loading" title="Loading module progress" />;
  if (error && !data) {
    return (
      <AsyncState
        kind="error"
        title="Module progress unavailable"
        detail={error}
        retry={() => void load()}
      />
    );
  }
  if (!data) return <AsyncState title="Module unavailable" detail="This module is not part of your enrolled course." />;
  return <ModuleProgressView data={data} />;
}

export function MockModuleMasteryProgress() {
  const { courseId = "", moduleId = "" } = useParams();
  const { state } = useMock();
  const data = getMockModuleMastery(state, courseId, moduleId);
  if (!data) {
    return (
      <AsyncState
        title="Module unavailable"
        detail="Return to your progress overview to choose a published module."
      />
    );
  }
  return <ModuleProgressView data={data} />;
}
