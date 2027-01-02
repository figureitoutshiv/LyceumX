import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  ClipboardList,
  Code2,
  MessageSquare,
} from "lucide-react";
import {
  AsyncState,
  Card,
  LinkButton,
  PageTitle,
} from "../../components/ui";
import { useMock } from "../../app/MockStateContext";
import {
  progressAdapter,
  type TopicMasteryActivity,
  type TopicMasteryData,
} from "../../services/api/progressAdapter";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import { getMockTopicMastery, toggleMockChecklistItem } from "./mockMastery";
import {
  LevelProgressBar,
  PendingCriteriaNotice,
  WeightedBreakdownStrip,
  ZoneBadge,
} from "./MasteryPrimitives";
import "./mastery.css";

function activityIcon(type: TopicMasteryActivity["activity_type"]) {
  if (type === "quiz") return <ClipboardList size={18} aria-hidden="true" />;
  if (type === "debug") return <Code2 size={18} aria-hidden="true" />;
  if (type === "industry") return <BookOpen size={18} aria-hidden="true" />;
  return <MessageSquare size={18} aria-hidden="true" />;
}

function activityActionPath(data: TopicMasteryData, type: TopicMasteryActivity["activity_type"]) {
  if (type === "interview") return null;
  if (isSupabaseConfigured) {
    return `/learn/${data.course_slug}/${data.slug}/${type}`;
  }
  return type === "industry"
    ? `/topics/${data.topic_id}/case`
    : `/topics/${data.topic_id}/${type}`;
}

function activityActionLabel(type: TopicMasteryActivity["activity_type"]) {
  if (type === "quiz") return "Open MCQ practice";
  if (type === "debug") return "Open debugging lab";
  if (type === "industry") return "Read case study";
  return "";
}

export function TopicProgressView({
  data,
  onToggleChecklist,
  busyKey,
  error,
}: {
  data: TopicMasteryData;
  onToggleChecklist: (
    activityType: "industry" | "interview",
    level: "0" | "1" | "X",
    itemKey: string,
    completed: boolean,
  ) => void;
  busyKey?: string | null;
  error?: string;
}) {
  return (
    <div className="mastery-page">
      <nav className="mastery-breadcrumbs" aria-label="Breadcrumb">
        <Link to="/progress">Progress</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/progress/courses/${data.course_id}`}>{data.course_title}</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/progress/courses/${data.course_id}/modules/${data.module_id}`}>
          {data.module_title}
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{data.title}</span>
      </nav>

      <PageTitle
        title={data.title}
        detail="Topic-wise progress toward minimum criteria across all four activity types."
      />

      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}

      <Card className={`zone-${data.zone}`}>
        <div className="mastery-hero">
          <div className="mastery-hero-main">
            <WeightedBreakdownStrip items={data.activities} />
            {data.has_pending_config && <PendingCriteriaNotice />}
          </div>
          <div className="mastery-hero-score" aria-live="polite">
            <ZoneBadge
              zone={data.zone}
              isDone={data.is_done}
              hasPendingConfig={data.has_pending_config}
            />
            <div className="mastery-score-value">
              {data.score.toFixed(1)}
              <small> / 100</small>
            </div>
            <span className="mastery-score-percent">{data.percentage}% complete</span>
          </div>
        </div>
      </Card>

      <section className="mastery-topic-grid" aria-label="Activity breakdown cards">
        {data.activities.map((activity) => {
          const isManual = activity.activity_type === "industry" || activity.activity_type === "interview";
          const expandByLevel =
            activity.activity_type === "industry"
              ? data.card_options.show_level_bars_for_case_study
              : activity.activity_type === "interview"
                ? data.card_options.show_level_bars_for_interview
                : true;
          const actionPath = activityActionPath(data, activity.activity_type);
          const pct = activity.percentage ?? 0;
          const effectivePct = Math.round(activity.effective_weight * 100);
          const basePct = Math.round(activity.weight * 100);

          return (
            <Card key={activity.activity_type} className="mastery-activity-card">
              <div className="mastery-activity-head">
                <div className="mastery-activity-title">
                  <span className="icon-box">{activityIcon(activity.activity_type)}</span>
                  <div>
                    <h2>{activity.label}</h2>
                    <div className="mastery-activity-meta">
                      {activity.is_configured
                        ? `${activity.completed_total} / ${activity.min_required_total} min · ${pct}%`
                        : "Criteria pending"}
                    </div>
                  </div>
                </div>
                <span
                  className="mastery-weight-pill"
                  title={
                    activity.is_configured && effectivePct !== basePct
                      ? `Base weight ${basePct}%, normalized to ${effectivePct}% while pending items are open.`
                      : `Weight ${basePct}%`
                  }
                >
                  {basePct}% weight
                  {activity.is_configured && effectivePct !== basePct ? ` (${effectivePct}% eff.)` : ""}
                </span>
              </div>

              {!isManual ? (
                <div className="mastery-levels-stack">
                  {activity.levels.map((level) => (
                    <LevelProgressBar
                      key={level.level}
                      label={level.label}
                      completed={level.completed_count}
                      minRequired={level.min_required}
                      totalAvailable={level.total_available}
                      percentage={level.percentage}
                      met={level.met}
                    />
                  ))}
                </div>
              ) : (
                <div className="mastery-levels-stack">
                  <LevelProgressBar
                    label={`Overall ${activity.label}`}
                    completed={activity.completed_total}
                    minRequired={activity.min_required_total}
                    totalAvailable={activity.pool_total}
                    percentage={activity.percentage}
                    met={activity.met}
                    large
                  />
                  <details className="mastery-checklist-disclosure" open={expandByLevel}>
                    <summary>By level (L0 / L1 / LX) &amp; completion tick-boxes</summary>
                    <div className="mastery-checklist-groups">
                      {activity.levels.map((level) => (
                        <div key={level.level} className="mastery-checklist-group">
                          <LevelProgressBar
                            label={level.label}
                            completed={level.completed_count}
                            minRequired={level.min_required}
                            totalAvailable={level.total_available}
                            percentage={level.percentage}
                            met={level.met}
                          />
                          {!!level.checklist_items.length && (
                            <div className="mastery-checklist-items" style={{ marginTop: 6 }}>
                              {level.checklist_items.map((item, idx) => {
                                const composite = `${activity.activity_type}:${level.level}:${item.item_key}`;
                                const disabled = busyKey === composite;
                                return (
                                  <label
                                    key={item.item_key}
                                    className={`mastery-check-chip${item.completed ? " is-checked" : ""}`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={item.completed}
                                      disabled={disabled}
                                      onChange={(event) =>
                                        onToggleChecklist(
                                          activity.activity_type as "industry" | "interview",
                                          level.level,
                                          item.item_key,
                                          event.target.checked,
                                        )
                                      }
                                    />
                                    <span>#{idx + 1}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              )}

              {activity.activity_type === "quiz" && (
                <div className="mastery-activity-stats">
                  <span>
                    Accuracy: <strong>{activity.correct_total} / {activity.completed_total}</strong> correct
                  </span>
                  <span>Synced from graded attempts</span>
                </div>
              )}

              {activity.activity_type === "debug" && (
                <div className="mastery-activity-stats">
                  <span>
                    Independent: <strong>{activity.independent_total}</strong>
                  </span>
                  <span>
                    Assisted: <strong>{activity.assisted_total}</strong>
                  </span>
                  <span>Synced from passing submissions</span>
                </div>
              )}

              <div className="mastery-activity-footer">
                <small className="muted">
                  Contributes <strong>{activity.score_contribution.toFixed(1)}</strong> pts
                </small>
                {actionPath && (
                  <LinkButton to={actionPath} variant="secondary">
                    {activityActionLabel(activity.activity_type)} <ArrowRight size={15} />
                  </LinkButton>
                )}
              </div>
            </Card>
          );
        })}
      </section>
    </div>
  );
}

export function LiveTopicProgress() {
  const { topicId = "" } = useParams();
  const [data, setData] = useState<TopicMasteryData | null>(null);
  const [error, setError] = useState("");
  const [toggleError, setToggleError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await progressAdapter.topicMastery(topicId));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load topic progress.");
    } finally {
      setLoading(false);
    }
  }, [topicId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleToggle(
    activityType: "industry" | "interview",
    level: "0" | "1" | "X",
    itemKey: string,
    completed: boolean,
  ) {
    const composite = `${activityType}:${level}:${itemKey}`;
    setBusyKey(composite);
    setToggleError("");
    try {
      const updated = await progressAdapter.setChecklistItem(
        topicId,
        activityType,
        level,
        itemKey,
        completed,
      );
      setData(updated);
    } catch (failure) {
      setToggleError(
        failure instanceof Error ? failure.message : "Could not save checklist update.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  if (loading && !data) return <AsyncState kind="loading" title="Loading topic progress" />;
  if (error && !data) {
    return (
      <AsyncState
        kind="error"
        title="Topic progress unavailable"
        detail={error}
        retry={() => void load()}
      />
    );
  }
  if (!data) {
    return <AsyncState title="Topic unavailable" detail="This topic is not in your enrolled courses." />;
  }
  return (
    <TopicProgressView
      data={data}
      onToggleChecklist={(...args) => void handleToggle(...args)}
      busyKey={busyKey}
      error={toggleError}
    />
  );
}

export function MockTopicProgress() {
  const { topicId = "" } = useParams();
  const { state, commit } = useMock();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const data = getMockTopicMastery(state, topicId);

  if (!data) {
    return (
      <AsyncState
        title="Topic unavailable"
        detail="Return to your progress overview to choose a published topic."
      />
    );
  }

  async function handleToggle(
    activityType: "industry" | "interview",
    level: "0" | "1" | "X",
    itemKey: string,
    completed: boolean,
  ) {
    const composite = `${activityType}:${level}:${itemKey}`;
    setBusyKey(composite);
    try {
      await commit((current) =>
        toggleMockChecklistItem(current, data!.topic_id, activityType, level, itemKey, completed),
      );
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <TopicProgressView
      data={data}
      onToggleChecklist={(...args) => void handleToggle(...args)}
      busyKey={busyKey}
    />
  );
}
