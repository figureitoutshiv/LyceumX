import { BookOpen, CheckCircle2, ClipboardCheck, Code2, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, formatDate } from "../../components/ui";
import type { ProgressData } from "../../services/api/progressAdapter";

export function ProgressMetrics({ data }: { data: ProgressData }) {
  const items = [
    { label: "Enrolled courses", value: data.courses.length, detail: "Courses in My Library", icon: BookOpen },
    { label: "Topics completed", value: data.topics_completed, detail: `${data.topics_started} topics started`, icon: CheckCircle2 },
    { label: "Quizzes submitted", value: data.quiz_attempts, detail: "Completed assessment attempts", icon: ClipboardCheck },
    { label: "Independent solves", value: data.independent_debug_solves, detail: "Debugging without hints", icon: Code2 },
    { label: "Case studies read", value: data.case_studies_read, detail: "Marked as read", icon: BookOpen },
  ];
  return <div className="progress-kpi-grid" aria-label="Activity in the selected date range">
    {items.map(({ label, value, detail, icon: Icon }) => <Card className="progress-kpi" key={label}>
      <div className="progress-kpi-label"><Icon size={18} aria-hidden="true" /><h3>{label}</h3></div>
      <strong className="progress-kpi-value">{value}</strong><small>{detail}</small>
    </Card>)}
  </div>;
}

export function PracticeFocus({ concepts }: { concepts: ProgressData["concepts"] }) {
  const supported = concepts.filter(item => item.n >= 5)
    .sort((a, b) => a.correct / a.n - b.correct / b.n || b.n - a.n);
  const choices = (supported.length ? supported : [...concepts].sort((a, b) => b.n - a.n)).slice(0, 3);
  return <Card className="progress-focus-panel">
    <div className="progress-panel-heading"><h3>Practice next</h3><span className="progress-panel-tag">Concepts</span></div>
    <p className="muted">{supported.length ? "Lowest accuracy among concepts with at least 5 graded answers." : "A few more answers will help identify where to focus."}</p>
    <div className="progress-focus-list">
      {choices.map((item, index) => <div className="progress-focus-row" key={item.concept}>
        <span className="progress-focus-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
        <div><strong>{item.concept}</strong><small>{item.correct} / {item.n} correct · n = {item.n}</small></div>
        <span className="progress-focus-score">{item.n >= 5 ? `${Math.round(item.correct / item.n * 100)}%` : "Learning"}</span>
      </div>)}
      {!choices.length && <p className="muted">Complete your first quiz to see concepts here.</p>}
    </div>
    <Link className="progress-panel-footer text-link" to={choices.length ? "/progress" : "/explore"}>
      {choices.length ? "View course analysis" : "Explore courses"}<ArrowRight size={15} aria-hidden="true" />
    </Link>
  </Card>;
}

export function ProgressActivity({ history }: { history: ProgressData["history"] }) {
  const row = (item: ProgressData["history"][number]) => {
    const Icon = item.type === "quiz" ? ClipboardCheck : item.type === "debug" ? Code2 : BookOpen;
    return <div className="progress-activity-row" key={`${item.type}-${item.id}`}>
      <span className="progress-activity-icon"><Icon size={16} aria-hidden="true" /></span>
      <div><Link className="text-link" to={`/learn/${item.course_slug}/${item.topic_slug}/${item.type}`}>{item.title}</Link>
        <small>{item.type === "industry" ? "Case study" : item.type === "debug" ? "Debugging" : "Quiz"} · {formatDate(item.at)}</small></div>
      <span className="progress-activity-outcome">{item.correct !== null ? `${item.correct} / ${item.total}` : item.outcome?.replaceAll("_", " ")}</span>
    </div>;
  };
  return <Card className="progress-activity-panel">
    <div className="progress-panel-heading"><h3>Recent activity</h3><span className="progress-panel-tag">Latest records</span></div>
    <div className="progress-activity-list">{history.slice(0, 4).map(row)}</div>
    {history.length > 4 && <details className="progress-history-disclosure">
      <summary>Show more activity ({history.length - 4})</summary>
      <div className="progress-activity-list">{history.slice(4).map(row)}</div>
    </details>}
    {!history.length && <div className="progress-chart-empty"><strong>Your learning log starts here</strong>
      <p className="muted">Completed activities will appear in this date range.</p>
      <Link className="text-link" to="/explore">Explore courses</Link></div>}
  </Card>;
}
