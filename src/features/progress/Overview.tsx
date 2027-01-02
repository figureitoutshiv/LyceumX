import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Flame } from "lucide-react";
import { AsyncState, Button, Card, LinkButton, PageTitle, ProgressStrip } from "../../components/ui";
import { preferredTimezone, usePreferences } from "../../lib/preferences";
import { progressAdapter, type OverviewData, type StudyCalendar, type StudyTask } from "../../services/api/progressAdapter";
import { quizApi } from "../../services/api/quizAdapter";

const taskLabels: Record<StudyTask["kind"], string> = {
  resume_quiz: "Resume quiz",
  resume_debug: "Resume debugging",
  resume_case: "Continue reading",
  review: "Retry review",
  practice: "Start Quick Practice",
  debug: "Start debugging",
  case: "Read case study",
  topic: "Open topic",
};

export function useOverviewRefresh(nextMidnight: string | undefined, refresh: () => void) {
  useEffect(() => {
    const rereadWhenVisible = () => { if (!document.hidden) refresh(); };
    const timer = nextMidnight
      ? window.setTimeout(refresh, Math.max(100, Date.parse(nextMidnight) - Date.now() + 100))
      : undefined;
    // A focus event and a visibility event can fire together. Refresh once.
    let pending: number | undefined;
    function queueRefresh() {
      window.clearTimeout(pending);
      pending = window.setTimeout(rereadWhenVisible, 100);
    }
    window.addEventListener("focus", queueRefresh);
    document.addEventListener("visibilitychange", queueRefresh);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(pending);
      window.removeEventListener("focus", queueRefresh);
      document.removeEventListener("visibilitychange", queueRefresh);
    };
  }, [nextMidnight, refresh]);
}

type OverviewProps = {
  calendar: StudyCalendar;
  name: string;
  task: StudyTask | null;
  due: number;
  summary: OverviewData["summary"];
  topics: ReactNode;
  startTask: (task: StudyTask) => Promise<void>;
  notice?: string;
  masteryAverage?: number | null;
};

const dayName = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" });
const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

export function Overview({ calendar, name, task, summary, topics, startTask, notice, masteryAverage }: OverviewProps) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  async function start() {
    if (!task || pending.current) return;
    pending.current = true;
    setStarting(true);
    setError("");
    try {
      await startTask(task);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t open the activity. Try again.");
    } finally {
      pending.current = false;
      setStarting(false);
    }
  }

  const days = calendar.streak_days;
  const firstName = name.trim().replace(/^(student|learner)\s+/i, "").split(/\s+/)[0] ?? "";
  const greeting = summary.topics_started > 0 ? "Welcome back" : "Welcome";
  return <>
    <PageTitle title={firstName ? `${greeting}, ${firstName}` : "Dashboard"} />
    <div className="dashboard-layout">
      <div className="dashboard-main">
        <Card className="overview-streak" aria-labelledby="overview-streak-title">
          <div className="row between wrap">
            <h2 id="overview-streak-title">Your Streak</h2>
            <span className={`overview-streak-count${days > 0 ? " is-active" : " is-idle"}`}>
              <Flame size={19} aria-hidden="true" /> {days}-day streak
            </span>
          </div>
          <ul className="overview-week" aria-label="Study activity over the last seven days">
            {calendar.study_week.map(day => {
              const date = new Date(day.date + "T00:00:00Z");
              const today = day.date === calendar.study_date;
              return <li key={day.date} data-studied={day.studied} aria-current={today ? "date" : undefined}>
                <span aria-hidden="true">{dayName.format(date)}</span>
                <span className="overview-day-mark" role="img"
                  aria-label={`${dayLabel.format(date)}${today ? ", today" : ""}, ${day.studied ? "studied" : "no study recorded"}`}>
                  {day.studied ? <Check size={14} aria-hidden="true" /> : <span aria-hidden="true" />}
                </span>
                {today && <small className="overview-today-label">Today</small>}
              </li>;
            })}
          </ul>
          <p className="muted">{calendar.studied_today ? "You studied today."
            : days ? "Complete a study activity today to keep your streak going."
              : "Complete a study activity to start your streak."}</p>
        </Card>
        <Card className="hero-card overview-task" aria-labelledby="overview-task-title">
          <h2 id="overview-task-title">Today’s Task</h2>
          {calendar.studied_today ? <>
            <h3 className="row"><Check size={20} aria-hidden="true" /> Done for today</h3>
            <p>You met your daily study goal.</p>
            <LinkButton to="/library" variant="secondary">Keep studying <ArrowRight size={16} aria-hidden="true" /></LinkButton>
          </> : task ? <>
            <h3>{task.title}</h3>
            <p>{task.reason}</p>
            <Button disabled={starting} onClick={() => void start()}>
              {starting ? "Opening activity…" : taskLabels[task.kind]} <ArrowRight size={16} aria-hidden="true" />
            </Button>
            {error && <p className="notice notice-error" role="alert">{error}</p>}
          </> : <>
            <h3>{summary.topics_available ? "You’re caught up" : "No practice available yet"}</h3>
            <LinkButton to="/library" variant="secondary">Browse library <ArrowRight size={16} aria-hidden="true" /></LinkButton>
          </>}
          {notice && <p className="muted" role="status">{notice}</p>}
        </Card>
      </div>
      <aside className="dashboard-side" aria-label="Study resources">
        <Card className="overview-due">
          <h2>Keep learning</h2>
          <p>Continue a course or discover a new topic.</p>
          <Link to="/explore" className="text-link">Explore courses <ArrowRight size={15} aria-hidden="true" /></Link>
        </Card>
        <section className="section overview-topics">
          <div className="row between wrap"><h2>Latest topics</h2><Link to="/explore" className="text-link">Explore</Link></div>
          {topics}
        </section>
        <Card>
          <h2>Progress summary</h2>
          <ProgressStrip label="Topics completed" value={summary.topics_completed} total={summary.topics_available} />
          {masteryAverage !== undefined && masteryAverage !== null && (
            <small>Average topic progress: <strong>{masteryAverage}%</strong></small>
          )}
          <small>{summary.topics_started} {summary.topics_started === 1 ? "topic" : "topics"} started</small>
          <Link className="text-link" to="/progress">View progress <ArrowRight size={15} aria-hidden="true" /></Link>
        </Card>
      </aside>
    </div>
  </>;
}

export function LiveOverview({
  renderTopics,
  masteryAverage,
}: {
  renderTopics: (topics: OverviewData["latest_topics"]) => ReactNode;
  masteryAverage?: number | null;
}) {
  const { timezone } = usePreferences();
  const navigate = useNavigate();
  const [request, setRequest] = useState(0);
  const [notice, setNotice] = useState("");
  const [report, setReport] = useState<{ data?: OverviewData; error?: string }>({});
  const refresh = useCallback(() => setRequest(value => value + 1), []);
  useEffect(() => {
    let active = true;
    void progressAdapter.overview(preferredTimezone()).then(
      data => { if (active) setReport({ data }); },
      failure => {
        if (active) setReport({
          error: failure instanceof Error ? failure.message : "Couldn’t load your study activity.",
        });
      },
    );
    return () => { active = false; };
  }, [timezone, request]);
  useOverviewRefresh(report.data?.next_midnight, refresh);

  async function startTask(task: StudyTask) {
    setNotice("");
    try {
      if (task.reason === "Continue learning this topic." && task.path) { navigate(task.path); return; }
      const latest = await progressAdapter.overview(preferredTimezone());
      if (latest.studied_today || !latest.task || latest.task.topic_id !== task.topic_id
        || latest.task.kind !== task.kind || latest.task.path !== task.path || latest.task.reason !== task.reason) {
        setReport({ data: latest });
        setNotice("Today’s recommendation has been updated.");
        return;
      }
      if (task.kind === "practice") {
        const attempt = await quizApi.startSession(task.topic_id, 5);
        navigate(`/topics/${task.topic_id}/quiz/run/${attempt.id}`);
        return;
      }
      if (task.path) navigate(task.path);
    } catch (error) {
      refresh();
      throw error;
    }
  }

  if (report.error) return <>
    <PageTitle title="Dashboard" />
    <AsyncState kind="error" title="Dashboard unavailable" detail={report.error} retry={refresh} />
    <LinkButton to="/library" variant="secondary">Browse library</LinkButton>
  </>;
  const data = report.data;
  if (!data) return <AsyncState kind="loading" title="Loading your dashboard" />;
  const task = data.task?.kind === "review" ? (data.latest_topics[0] ? {
    kind: "topic" as const, topic_id: data.latest_topics[0].topic_id, title: data.latest_topics[0].title,
    reason: "Continue learning this topic.", path: `/topics/${data.latest_topics[0].topic_id}`,
  } : null) : data.task;
  return <Overview calendar={data} name={data.display_name} task={task} due={0}
    summary={data.summary} topics={renderTopics(data.latest_topics.slice(0, 3))}
    startTask={startTask} notice={notice} masteryAverage={masteryAverage} />;
}
