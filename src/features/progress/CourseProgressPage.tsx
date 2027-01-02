import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Info } from "lucide-react";
import { AsyncState, Card, PageTitle } from "../../components/ui";
import { useMock } from "../../app/MockStateContext";
import {
  progressAdapter,
  type CourseMasteryData,
  type ProgressData,
} from "../../services/api/progressAdapter";
import { strategyLabel } from "./masteryConfig";
import { getMockCourseMastery } from "./mockMastery";
import { AccuracyBars } from "./ProgressCharts";
import { ProgressActivity, ProgressMetrics } from "./ProgressDashboardPanels";
import { ZoneBadge } from "./MasteryPrimitives";
import "./mastery.css";

export function CourseProgressView({
  data,
  evidence,
}: {
  data: CourseMasteryData;
  evidence?: ProgressData | null;
}) {
  return (
    <div className="mastery-page">
      <nav className="mastery-breadcrumbs" aria-label="Breadcrumb">
        <Link to="/progress">Progress</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{data.title}</span>
      </nav>

      <div className="mastery-course-top">
        <div className="mastery-course-heading">
          <PageTitle
            title={data.title}
            detail="Course-wise breakdown across modules. Select any module to inspect topic-level progress."
          />
          {data.has_pending_config && (
            <p className="mastery-course-pending" role="note">
              <Info size={14} aria-hidden="true" />
              Debugging criteria pending confirmation. Score is provisional.
            </p>
          )}
        </div>
        <div className={`mastery-course-summary zone-${data.zone}`}>
          <div className="mastery-course-summary-line">
            <strong className="mastery-course-completion">
              {data.topics_done} / {data.topics_total} Topics Completed
            </strong>
            <div
              className="mastery-bar-track mastery-course-inline-track"
              role="progressbar"
              aria-label={`${data.title}: ${data.percentage}% complete`}
              aria-valuenow={data.percentage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="mastery-bar-fill" style={{ width: `${Math.min(100, Math.max(0, data.percentage))}%` }} />
            </div>
            <strong className="mastery-course-score" aria-live="polite">
              {data.score.toFixed(1)} / 100 ({data.percentage}%)
            </strong>
            <ZoneBadge zone={data.zone} hasPendingConfig={data.has_pending_config} compact />
            <span className="mastery-course-rule">
              Course rule: {strategyLabel(data.strategy)}
            </span>
          </div>
        </div>
      </div>

      <section className="progress-dashboard-section" aria-label="Course modules">
        <div className="progress-section-heading">
          <h2>Your Course Modules</h2>
          <small>{data.modules.length} {data.modules.length === 1 ? "module" : "modules"}</small>
        </div>
        <div className="mastery-module-list">
          {data.modules.map((mod) => (
            <Link
              key={mod.module_id}
              to={`/progress/courses/${data.course_id}/modules/${mod.module_id}`}
              className={`mastery-course-module-row zone-${mod.zone}`}
            >
              <div className="mastery-course-module-left">
                <div className="row between wrap">
                  <h3>{mod.title}</h3>
                  <small className="muted">
                    {mod.topics_done} / {mod.topic_count} topics DONE
                  </small>
                </div>
                <div
                  className="mastery-bar-track mastery-bar-track-lg"
                  role="progressbar"
                  aria-label={`${mod.title}: ${mod.percentage}% (${mod.zone} zone)`}
                  aria-valuenow={mod.percentage}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="mastery-bar-fill"
                    style={{ width: `${Math.min(100, Math.max(0, mod.percentage))}%` }}
                  />
                </div>
              </div>
              <div className="mastery-course-module-right">
                <ZoneBadge zone={mod.zone} compact />
                <div className="mastery-course-module-score">
                  <strong>{mod.score.toFixed(1)} / 100</strong>
                  <small>{mod.percentage}%</small>
                </div>
                <ArrowRight size={18} aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {evidence && (
        <details className="mastery-checklist-disclosure">
          <summary>Detailed activity &amp; evidence</summary>
          <div className="stack" style={{ marginTop: 14 }}>
            <ProgressMetrics data={evidence} />
            <Card>
              <AccuracyBars rows={evidence.concepts} sortable collapsible />
            </Card>
            <ProgressActivity history={evidence.history} />
          </div>
        </details>
      )}
    </div>
  );
}

export function LiveCourseMasteryProgress() {
  const { courseId = "" } = useParams();
  const [data, setData] = useState<CourseMasteryData | null>(null);
  const [evidence, setEvidence] = useState<ProgressData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [masteryRes, progressRes] = await Promise.all([
        progressAdapter.courseMastery(courseId),
        progressAdapter.progress(courseId, null).catch(() => null),
      ]);
      setData(masteryRes);
      setEvidence(progressRes);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load course progress.");
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <AsyncState kind="loading" title="Loading course progress" />;
  if (error && !data) {
    return (
      <AsyncState
        kind="error"
        title="Course progress unavailable"
        detail={error}
        retry={() => void load()}
      />
    );
  }
  if (!data) return <AsyncState title="Course unavailable" detail="This course is not in your enrolled list." />;
  return <CourseProgressView data={data} evidence={evidence} />;
}

export function MockCourseMasteryProgress() {
  const { courseId = "" } = useParams();
  const { state } = useMock();
  const data = getMockCourseMastery(state, courseId);
  if (!data) {
    return (
      <AsyncState
        title="Course unavailable"
        detail="Return to your progress overview to choose a published course."
      />
    );
  }
  return <CourseProgressView data={data} />;
}
