import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { AsyncState, Card, LinkButton, PageTitle } from "../../components/ui";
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

      {/* Wireframe ("Your Course Modules"): L0/L1/LX bars on left; zone, score/100, % on right */}
      <Card className={`zone-${data.zone}`}>
        <div className="mastery-wireframe-row">
          <div className="mastery-wireframe-levels">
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
          <div className="mastery-wireframe-summary" aria-live="polite">
            <ZoneBadge zone={data.zone} hasPendingConfig={data.has_pending_config} />
            <div className="mastery-score-value">
              {data.score.toFixed(1)}
              <small> / 100</small>
            </div>
            <span className="mastery-score-percent">{data.percentage}%</span>
          </div>
        </div>
        <div style={{ marginTop: 18 }}>
          <WeightedBreakdownStrip items={data.activity_scores} />
        </div>
        {data.has_pending_config && (
          <div style={{ marginTop: 12 }}>
            <PendingCriteriaNotice />
          </div>
        )}
      </Card>

      <section className="progress-dashboard-section" aria-label="Topics in module">
        <div className="progress-section-heading">
          <h2>Topics in {data.title}</h2>
          <small>{data.topics.length} {data.topics.length === 1 ? "topic" : "topics"}</small>
        </div>
        <div className="mastery-module-list">
          {data.topics.map((topic) => (
            <Card key={topic.topic_id} className={`zone-${topic.zone}`}>
              <div className="mastery-wireframe-row">
                <div className="mastery-course-module-left">
                  <div className="row between wrap">
                    <h3 style={{ margin: 0 }}>{topic.title}</h3>
                    <ZoneBadge
                      zone={topic.zone}
                      isDone={topic.is_done}
                      hasPendingConfig={topic.has_pending_config}
                      compact
                    />
                  </div>
                  <div className="mastery-bar-track" role="progressbar" aria-label={`${topic.title}: ${topic.percentage}%`} aria-valuenow={topic.percentage} aria-valuemin={0} aria-valuemax={100}>
                    <div className="mastery-bar-fill" style={{ width: `${Math.min(100, Math.max(0, topic.percentage))}%` }} />
                  </div>
                  <LevelMiniBars bars={topic.level_bars} />
                  <small className="muted">
                    {topic.completed_activities} / {topic.total_activities} configured activities met minimum criteria
                  </small>
                </div>
                <div className="mastery-wireframe-summary">
                  <div className="mastery-course-module-score">
                    <strong>{topic.score.toFixed(1)} / 100</strong>
                    <small>{topic.percentage}%</small>
                  </div>
                  <div className="row wrap">
                    <LinkButton
                      to={`/progress/courses/${data.course_id}/modules/${data.module_id}/topics/${topic.topic_id}`}
                    >
                      Topic breakdown <ArrowRight size={15} />
                    </LinkButton>
                    <Link className="text-link" to={`/topics/${topic.topic_id}`}>
                      Open topic
                    </Link>
                  </div>
                </div>
              </div>
            </Card>
          ))}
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
