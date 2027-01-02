import type {
  CourseZoneStrategy,
  MasteryActivityType,
  MasteryConfig,
  MasteryLevel,
  ProgressZone,
} from "../../types";

export const MASTERY_ACTIVITY_ORDER: readonly MasteryActivityType[] = [
  "quiz",
  "debug",
  "industry",
  "interview",
];

export const MASTERY_LEVEL_ORDER: readonly MasteryLevel[] = ["0", "1", "X"];

export const ACTIVITY_LABELS: Record<MasteryActivityType, string> = {
  quiz: "MCQ",
  debug: "Debugging",
  industry: "Case Study",
  interview: "Interview Questions",
};

export const ACTIVITY_SHORT_LABELS: Record<MasteryActivityType, string> = {
  quiz: "MCQ",
  debug: "Debug",
  industry: "Cases",
  interview: "Interview",
};

export const LEVEL_LABELS: Record<MasteryLevel, string> = {
  "0": "Level 0",
  "1": "Level 1",
  X: "Level X",
};

export const LEVEL_SHORT_LABELS: Record<MasteryLevel, string> = {
  "0": "L0",
  "1": "L1",
  X: "LX",
};

export const ACTIVITY_WEIGHTS: Record<MasteryActivityType, number> = {
  quiz: 0.2,
  debug: 0.3,
  industry: 0.2,
  interview: 0.3,
};

export const ZONE_THRESHOLDS = {
  red_max_exclusive: 40,
  yellow_max_exclusive: 80,
};

export const COURSE_ZONE_STRATEGY: CourseZoneStrategy = "average";

export const TOPIC_CARD_OPTIONS = {
  show_level_bars_for_case_study: false,
  show_level_bars_for_interview: false,
};

export const DEFAULT_MIN_CRITERIA: Record<
  MasteryActivityType,
  Record<MasteryLevel, { minRequired: number | null; totalAvailable: number | null }>
> = {
  quiz: {
    "0": { minRequired: 20, totalAvailable: 40 },
    "1": { minRequired: 20, totalAvailable: 35 },
    X: { minRequired: 10, totalAvailable: 25 },
  },
  debug: {
    "0": { minRequired: null, totalAvailable: null },
    "1": { minRequired: null, totalAvailable: null },
    X: { minRequired: null, totalAvailable: null },
  },
  industry: {
    "0": { minRequired: 3, totalAvailable: 5 },
    "1": { minRequired: 1, totalAvailable: 3 },
    X: { minRequired: 1, totalAvailable: 1 },
  },
  interview: {
    "0": { minRequired: 12, totalAvailable: 18 },
    "1": { minRequired: 10, totalAvailable: 15 },
    X: { minRequired: 5, totalAvailable: 10 },
  },
};

export const DEFAULT_MASTERY_CONFIG: MasteryConfig = {
  weights: ACTIVITY_WEIGHTS,
  thresholds: ZONE_THRESHOLDS,
  courseZoneStrategy: COURSE_ZONE_STRATEGY,
  cardOptions: TOPIC_CARD_OPTIONS,
};

export function difficultyToLevel(difficulty: string | null | undefined): MasteryLevel {
  const normalized = (difficulty ?? "").trim().toLowerCase();
  if (normalized === "advanced" || normalized === "hard" || normalized === "x") return "X";
  if (normalized === "intermediate" || normalized === "medium" || normalized === "1") return "1";
  return "0";
}

export function zoneLabel(zone: ProgressZone): string {
  if (zone === "green") return "Green Zone";
  if (zone === "yellow") return "Yellow Zone";
  return "Red Zone";
}

export function strategyLabel(strategy: CourseZoneStrategy): string {
  if (strategy === "lowest") return "Lowest module zone";
  if (strategy === "weighted") return "Topic-weighted average";
  return "Average of modules";
}

export function buildDefaultChecklistKeys(
  activityType: MasteryActivityType,
  level: MasteryLevel,
  count: number,
): string[] {
  const prefix = activityType === "industry" ? "case" : activityType === "interview" ? "iq" : activityType;
  const safeCount = Math.max(0, Math.min(200, count));
  return Array.from({ length: safeCount }, (_, index) => `${prefix}-${level}-${index + 1}`);
}
