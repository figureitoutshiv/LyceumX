import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { ProgressZone } from "../../types";
import type { MasteryLevelBar } from "../../services/api/progressAdapter";
import { LEVEL_SHORT_LABELS, zoneLabel } from "./masteryConfig";
import "./mastery.css";

export function ZoneBadge({
  zone,
  isDone = false,
  hasPendingConfig = false,
  compact = false,
}: {
  zone: ProgressZone;
  isDone?: boolean;
  hasPendingConfig?: boolean;
  compact?: boolean;
}) {
  const Icon = zone === "green" ? CheckCircle2 : zone === "yellow" ? AlertTriangle : AlertCircle;
  const text = isDone
    ? hasPendingConfig
      ? "DONE · Green Zone*"
      : "DONE · Green Zone"
    : zoneLabel(zone);
  return (
    <span className={`zone-badge zone-${zone}${compact ? " zone-badge-compact" : ""}`}>
      <Icon size={compact ? 12 : 14} aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

export function LevelProgressBar({
  label,
  completed,
  minRequired,
  totalAvailable,
  percentage,
  met,
  zone,
  subtitle,
  large = false,
}: {
  label: string;
  completed: number;
  minRequired: number | null;
  totalAvailable?: number | null;
  percentage: number | null;
  met?: boolean | null;
  zone?: ProgressZone;
  subtitle?: string;
  large?: boolean;
}) {
  if (minRequired === null) {
    return (
      <div className="mastery-level-bar">
        <div className="mastery-level-bar-head">
          <span className="mastery-level-bar-label">{label}</span>
          <span className="mastery-level-bar-meta">
            {completed} completed{totalAvailable !== null && totalAvailable !== undefined ? ` of ${totalAvailable}` : ""}
          </span>
        </div>
        <div className="mastery-bar-pending">
          Criteria pending owner confirmation
        </div>
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, percentage ?? 0));
  const resolvedZone: ProgressZone =
    zone ?? (met ? "green" : pct < 40 ? "red" : pct < 80 ? "yellow" : "yellow");

  return (
    <div className={`mastery-level-bar zone-${resolvedZone}`}>
      <div className="mastery-level-bar-head">
        <span className="mastery-level-bar-label">
          {met && <CheckCircle2 size={13} aria-hidden="true" style={{ color: "var(--zone-fg)" }} />}
          {label}
        </span>
        <span className="mastery-level-bar-meta">
          {completed} / {minRequired} min
          {totalAvailable !== null && totalAvailable !== undefined ? ` · pool ${totalAvailable}` : ""}
          {" · "}
          <strong>{pct}%</strong>
        </span>
      </div>
      <div
        className={`mastery-bar-track${large ? " mastery-bar-track-lg" : ""}`}
        role="progressbar"
        aria-label={`${label}: ${pct}%`}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="mastery-bar-fill" style={{ width: `${pct}%` }} />
      </div>
      {subtitle && <small className="muted">{subtitle}</small>}
    </div>
  );
}

export function WeightedBreakdownStrip({
  items,
}: {
  items: {
    activity_type: string;
    label: string;
    weight: number;
    effective_weight: number;
    is_configured: boolean;
    percentage: number | null;
    score_contribution: number;
  }[];
}) {
  return (
    <div className="mastery-weight-strip" aria-label="Weighted score breakdown">
      <div className="mastery-weight-bar" aria-hidden="true">
        {items.map((item) => {
          const basis = item.is_configured ? item.effective_weight : item.weight;
          const fillPct = item.is_configured ? Math.max(0, Math.min(100, item.percentage ?? 0)) : 0;
          return (
            <div
              key={item.activity_type}
              className={`mastery-weight-seg${item.is_configured ? "" : " is-pending"}`}
              style={{ flex: Math.max(0.05, basis) }}
              title={`${item.label}: ${Math.round(item.weight * 100)}% weight`}
            >
              <span className="mastery-weight-seg-fill" style={{ width: `${fillPct}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mastery-weight-legend">
        {items.map((item) => (
          <span key={item.activity_type}>
            <strong>{item.label}</strong> {Math.round(item.weight * 100)}%
            {item.is_configured
              ? ` (${item.score_contribution.toFixed(1)} pts)`
              : " (pending)"}
          </span>
        ))}
      </div>
    </div>
  );
}

export function LevelMiniBars({ bars }: { bars: MasteryLevelBar[] }) {
  return (
    <div className="mastery-mini-bars" aria-label="Progress by level">
      {bars.map((bar) => (
        <div className={`mastery-mini-bar zone-${bar.zone}`} key={bar.level}>
          <strong>{LEVEL_SHORT_LABELS[bar.level]}</strong>
          <span
            className="mastery-mini-bar-track"
            role="progressbar"
            aria-label={`${LEVEL_SHORT_LABELS[bar.level]}: ${bar.percentage}%`}
            aria-valuenow={bar.percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span className="mastery-mini-bar-fill" style={{ width: `${Math.min(100, Math.max(0, bar.percentage))}%` }} />
          </span>
          <span>{bar.percentage}%</span>
        </div>
      ))}
    </div>
  );
}

export function PendingCriteriaNotice() {
  return (
    <div className="mastery-pending-note" role="note">
      <Info size={15} aria-hidden="true" />
      <span>
        Debugging minimum criteria are pending confirmation. Active activity weights are currently
        normalized across the confirmed activities so your score stays out of 100.
      </span>
    </div>
  );
}
