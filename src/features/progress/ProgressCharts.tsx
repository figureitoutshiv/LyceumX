import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Card, FormField, formatDate } from "../../components/ui";
import "./progressCharts.css";

type Slice = { label: string; value: number; color: string };
export function ProgressDonut({ title, detail, slices, unit, children }: {
  title: string; detail: string; slices: Slice[]; unit: string; children?: ReactNode;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const circumference = 2 * Math.PI * 58;
  return <Card className="progress-chart-card">
    <div><h3>{title}</h3><p className="muted">{detail}</p></div>
    <div className="progress-donut-layout">
      <div className="progress-donut" aria-hidden="true">
        <svg viewBox="0 0 144 144">
          <circle cx="72" cy="72" r="58" fill="none" stroke="var(--border)" strokeWidth="16" />
          {total > 0 && slices.map((slice, index) => {
            const offset = slices.slice(0, index).reduce((sum, item) => sum + item.value, 0);
            return <circle key={slice.label} cx="72" cy="72" r="58" fill="none" stroke={slice.color}
              strokeWidth="16" strokeDasharray={`${slice.value / total * circumference} ${circumference}`}
              strokeDashoffset={-offset / total * circumference} transform="rotate(-90 72 72)" />;
          })}
        </svg>
        <div className="progress-donut-center"><strong>{total}</strong><small>{unit}</small></div>
      </div>
      <ul className="progress-chart-legend" aria-label={title}>
        {slices.map(slice => <li key={slice.label}>
          <span className="progress-chart-dot" style={{ background: slice.color }} aria-hidden="true" />
          <span>{slice.label}</span><strong>{slice.value}</strong>
        </li>)}
      </ul>
    </div>
    {!total && <small>No data yet. Your chart will fill as you learn.</small>}
    {children}
  </Card>;
}

type Accuracy = { concept: string; correct: number; n: number };
export function AccuracyBars({ rows, sortable = false, collapsible = false }: { rows: Accuracy[]; sortable?: boolean; collapsible?: boolean }) {
  const [sort, setSort] = useState("accuracy");
  const sorted = [...rows].sort((a, b) => sort === "name" ? a.concept.localeCompare(b.concept)
    : sort === "sample" ? b.n - a.n
    : Number(a.n < 5) - Number(b.n < 5) || a.correct / Math.max(1, a.n) - b.correct / Math.max(1, b.n)
      || a.concept.localeCompare(b.concept));
  const content = <div className="progress-accuracy">
    {sortable && <div className="row between wrap">
      <small>Correct answers out of all graded answers. Samples below 5 need more practice.</small>
      <FormField label="Sort concepts"><select value={sort} onChange={event => setSort(event.target.value)}>
        <option value="accuracy">Lowest accuracy first</option><option value="sample">Most evidence first</option>
        <option value="name">Concept name</option>
      </select></FormField>
    </div>}
    {(sortable ? sorted : rows).map(row => <div className="progress-accuracy-row" key={row.concept}>
      <div className="row between wrap"><strong>{row.concept}</strong>
        <small>{row.correct} / {row.n} correct · n = {row.n}{row.n >= 5 ? ` · ${Math.round(row.correct / row.n * 100)}%` : " · building evidence"}</small>
      </div>
      <div className="progress-accuracy-track" aria-hidden="true">
        {row.n >= 5 && <span style={{ width: `${Math.min(100, Math.max(0, row.correct / row.n * 100))}%` }} />}
      </div>
    </div>)}
    {!rows.length && <p className="muted">No graded answers in this range. Complete a quiz to start building evidence.</p>}
  </div>;
  return collapsible ? <details className="progress-concepts-disclosure">
    <summary>
      <h3>Concept accuracy <small>({rows.length})</small></h3>
      <span className="progress-concepts-toggle">
        <span className="progress-concepts-expand">Expand</span>
        <span className="progress-concepts-collapse">Collapse</span>
        <ChevronDown size={16} aria-hidden="true" />
      </span>
    </summary>
    {content}
  </details> : content;
}

type QuizPoint = { id: string; at: string; title: string; correct: number; total: number };
export function QuizScoreChart({ attempts }: { attempts: QuizPoint[] }) {
  const points = attempts.filter(item => item.total > 0).sort((a, b) => a.at.localeCompare(b.at)).slice(-12);
  const [selected, setSelected] = useState<string | null>(null);
  const active = points.find(point => point.id === selected) ?? points.at(-1);
  return <Card className="progress-chart-card">
    <div><h3>Recent quiz scores</h3>
      <p className="muted">Up to 12 quizzes from the available history, oldest to newest. Select a bar for details.</p></div>
    {active ? <>
      <div className="progress-score-chart">
        <div className="progress-score-axis" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
        <div className="progress-score-bars" role="group" aria-label="Recent quiz results">
          {points.map((point, index) => <button type="button" key={point.id}
            className={`progress-score-column ${active.id === point.id ? "is-active" : ""}`}
            aria-pressed={active.id === point.id}
            aria-label={`Quiz ${index + 1}: ${point.title}, ${point.correct} of ${point.total} correct, ${formatDate(point.at)}`}
            onClick={() => setSelected(point.id)}>
            <span className="progress-score-bar-area" aria-hidden="true"><span className="progress-score-bar"
              style={{ height: `${Math.min(100, Math.max(0, point.correct / point.total * 100))}%` }} /></span>
            <span className="progress-score-index" aria-hidden="true">{index + 1}</span>
          </button>)}
        </div>
      </div>
      <div className="progress-score-detail" aria-live="polite">
        <div><strong>{active.title}</strong><small>{formatDate(active.at)}</small></div>
        <div><strong>{active.correct} / {active.total} correct</strong><small>{active.total < 5 ? "Small question sample" : "Submitted quiz result"}</small></div>
      </div>
      <small>Quiz lengths and difficulty vary; scores alone do not measure mastery.</small>
    </> : <div className="progress-chart-empty"><strong>Your next quiz starts the graph</strong>
      <p className="muted">Submitted quizzes in this date range will appear here.</p></div>}
  </Card>;
}
