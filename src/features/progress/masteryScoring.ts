import type {
  CourseZoneStrategy,
  MasteryActivityType,
  MasteryConfig,
  MasteryLevel,
  ProgressZone,
} from "../../types";

const MASTERY_ACTIVITY_ORDER: readonly MasteryActivityType[] = [
  "quiz",
  "debug",
  "industry",
  "interview",
];

const MASTERY_LEVEL_ORDER: readonly MasteryLevel[] = ["0", "1", "X"];

const ACTIVITY_LABELS: Record<MasteryActivityType, string> = {
  quiz: "MCQ",
  debug: "Debugging",
  industry: "Case Study",
  interview: "Interview Questions",
};

const LEVEL_LABELS: Record<MasteryLevel, string> = {
  "0": "Level 0",
  "1": "Level 1",
  X: "Level X",
};

const DEFAULT_MASTERY_CONFIG: MasteryConfig = {
  weights: { quiz: 0.2, debug: 0.3, industry: 0.2, interview: 0.3 },
  thresholds: { red_max_exclusive: 40, yellow_max_exclusive: 80 },
  courseZoneStrategy: "average",
  cardOptions: {
    show_level_bars_for_case_study: false,
    show_level_bars_for_interview: false,
  },
};

export type CellStatus = "pending_config" | "optional" | "met" | "in_progress" | "not_started";

export interface RawLevelInput {
  level: MasteryLevel;
  completedCount: number;
  correctCount?: number;
  independentCount?: number;
  assistedCount?: number;
  minRequired: number | null;
  totalAvailable: number | null;
}

export interface ComputedLevelScore {
  level: MasteryLevel;
  label: string;
  completed_count: number;
  correct_count: number;
  independent_count: number;
  assisted_count: number;
  min_required: number | null;
  total_available: number | null;
  ratio: number | null;
  percentage: number | null;
  met: boolean | null;
  status: CellStatus;
}

export interface ComputedActivityScore {
  activity_type: MasteryActivityType;
  label: string;
  weight: number;
  effective_weight: number;
  is_configured: boolean;
  met: boolean | null;
  ratio: number | null;
  percentage: number | null;
  score_contribution: number;
  completed_total: number;
  min_required_total: number | null;
  pool_total: number | null;
  correct_total: number;
  independent_total: number;
  assisted_total: number;
  levels: ComputedLevelScore[];
}

export interface ComputedTopicScore {
  is_done: boolean;
  has_pending_config: boolean;
  score: number;
  percentage: number;
  zone: ProgressZone;
  active_weight_sum: number;
  activities: ComputedActivityScore[];
}

export interface ComputedLevelBar {
  level: MasteryLevel;
  completed: number;
  min_required: number;
  percentage: number;
  zone: ProgressZone;
}

export interface ComputedModuleScore {
  score: number;
  percentage: number;
  zone: ProgressZone;
  has_pending_config: boolean;
  active_weight_sum: number;
  level_bars: ComputedLevelBar[];
  activity_scores: {
    activity_type: MasteryActivityType;
    label: string;
    weight: number;
    effective_weight: number;
    is_configured: boolean;
    percentage: number | null;
    score_contribution: number;
  }[];
}

export interface ComputedCourseScore {
  score: number;
  percentage: number;
  zone: ProgressZone;
  strategy: CourseZoneStrategy;
  has_pending_config: boolean;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function deriveZoneFromScore(
  score: number,
  thresholds: MasteryConfig["thresholds"] = DEFAULT_MASTERY_CONFIG.thresholds,
): ProgressZone {
  if (score < thresholds.red_max_exclusive) return "red";
  if (score < thresholds.yellow_max_exclusive) return "yellow";
  return "green";
}

export function worstZone(zones: ProgressZone[]): ProgressZone {
  if (!zones.length) return "red";
  if (zones.includes("red")) return "red";
  if (zones.includes("yellow")) return "yellow";
  return "green";
}

export function computeLevelCell(input: RawLevelInput): ComputedLevelScore {
  const completed = Math.max(0, input.completedCount);
  const correct = Math.max(0, Math.min(completed, input.correctCount ?? 0));
  const independent = Math.max(0, input.independentCount ?? 0);
  const assisted = Math.max(0, input.assistedCount ?? 0);

  if (input.minRequired === null) {
    return {
      level: input.level,
      label: LEVEL_LABELS[input.level],
      completed_count: completed,
      correct_count: correct,
      independent_count: independent,
      assisted_count: assisted,
      min_required: null,
      total_available: input.totalAvailable,
      ratio: null,
      percentage: null,
      met: null,
      status: "pending_config",
    };
  }

  if (input.minRequired === 0) {
    return {
      level: input.level,
      label: LEVEL_LABELS[input.level],
      completed_count: completed,
      correct_count: correct,
      independent_count: independent,
      assisted_count: assisted,
      min_required: 0,
      total_available: input.totalAvailable,
      ratio: 1,
      percentage: 100,
      met: true,
      status: "optional",
    };
  }

  const ratio = Math.max(0, Math.min(1, completed / input.minRequired));
  const percentage = Math.round(ratio * 100);
  const met = completed >= input.minRequired;
  const status: CellStatus = met ? "met" : completed > 0 ? "in_progress" : "not_started";

  return {
    level: input.level,
    label: LEVEL_LABELS[input.level],
    completed_count: completed,
    correct_count: correct,
    independent_count: independent,
    assisted_count: assisted,
    min_required: input.minRequired,
    total_available: input.totalAvailable,
    ratio,
    percentage,
    met,
    status,
  };
}

export function computeTopicMastery(
  input: Record<MasteryActivityType, RawLevelInput[]>,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): ComputedTopicScore {
  const prelim = MASTERY_ACTIVITY_ORDER.map((activityType) => {
    const rawLevels = MASTERY_LEVEL_ORDER.map(
      (level) =>
        input[activityType].find((entry) => entry.level === level) ?? {
          level,
          completedCount: 0,
          correctCount: 0,
          independentCount: 0,
          assistedCount: 0,
          minRequired: null,
          totalAvailable: null,
        },
    );
    const levels = rawLevels.map(computeLevelCell);
    const requiredLevels = levels.filter((lvl) => lvl.min_required !== null && lvl.min_required > 0);
    const isConfigured = requiredLevels.length > 0;
    const hasPendingLevel = levels.some((lvl) => lvl.status === "pending_config");
    const ratio = isConfigured
      ? requiredLevels.reduce((sum, lvl) => sum + (lvl.ratio ?? 0), 0) / requiredLevels.length
      : null;
    const met = isConfigured ? requiredLevels.every((lvl) => lvl.met === true) : null;
    const completedTotal = levels.reduce((sum, lvl) => sum + lvl.completed_count, 0);
    const minRequiredTotal = isConfigured
      ? requiredLevels.reduce((sum, lvl) => sum + (lvl.min_required ?? 0), 0)
      : null;
    const poolTotal = levels.some((lvl) => lvl.total_available !== null)
      ? levels.reduce((sum, lvl) => sum + (lvl.total_available ?? 0), 0)
      : null;
    const correctTotal = levels.reduce((sum, lvl) => sum + lvl.correct_count, 0);
    const independentTotal = levels.reduce((sum, lvl) => sum + lvl.independent_count, 0);
    const assistedTotal = levels.reduce((sum, lvl) => sum + lvl.assisted_count, 0);
    return {
      activity_type: activityType,
      label: ACTIVITY_LABELS[activityType],
      weight: config.weights[activityType],
      is_configured: isConfigured,
      has_pending_level: hasPendingLevel,
      ratio,
      percentage: ratio === null ? null : Math.round(ratio * 100),
      met,
      completed_total: completedTotal,
      min_required_total: minRequiredTotal,
      pool_total: poolTotal,
      correct_total: correctTotal,
      independent_total: independentTotal,
      assisted_total: assistedTotal,
      levels,
    };
  });

  const activeWeightSum = prelim.reduce(
    (sum, item) => sum + (item.is_configured ? item.weight : 0),
    0,
  );
  const configuredActivities = prelim.filter((item) => item.is_configured);
  const hasPendingConfig = prelim.some((item) => !item.is_configured || item.has_pending_level);

  const activities: ComputedActivityScore[] = prelim.map((entry) => {
    const { has_pending_level, ...item } = entry;
    void has_pending_level;
    const effectiveWeight = item.is_configured && activeWeightSum > 0 ? item.weight / activeWeightSum : 0;
    const contribution = item.ratio === null ? 0 : round1(item.ratio * 100 * effectiveWeight);
    return {
      ...item,
      effective_weight: round4(effectiveWeight),
      score_contribution: contribution,
    };
  });

  const rawScore =
    activeWeightSum > 0
      ? prelim.reduce(
          (sum, item) =>
            item.is_configured && item.ratio !== null
              ? sum + item.ratio * 100 * (item.weight / activeWeightSum)
              : sum,
          0,
        )
      : 0;
  const score = round1(rawScore);
  const percentage = Math.round(score);
  const isDone =
    configuredActivities.length > 0 && configuredActivities.every((item) => item.met === true);

  // Spec §3 rule: at topic level, Green Zone strictly requires all configured minimums to be met.
  const rawZone = deriveZoneFromScore(score, config.thresholds);
  const zone: ProgressZone = isDone ? "green" : rawZone === "green" ? "yellow" : rawZone;

  return {
    is_done: isDone,
    has_pending_config: hasPendingConfig,
    score,
    percentage,
    zone,
    active_weight_sum: round4(activeWeightSum),
    activities,
  };
}

export function computeModuleMastery(
  topics: ComputedTopicScore[],
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): ComputedModuleScore {
  if (!topics.length) {
    return {
      score: 0,
      percentage: 0,
      zone: "red",
      has_pending_config: false,
      active_weight_sum: 0,
      level_bars: MASTERY_LEVEL_ORDER.map((level) => ({
        level,
        completed: 0,
        min_required: 0,
        percentage: 0,
        zone: "red",
      })),
      activity_scores: MASTERY_ACTIVITY_ORDER.map((activityType) => ({
        activity_type: activityType,
        label: ACTIVITY_LABELS[activityType],
        weight: config.weights[activityType],
        effective_weight: 0,
        is_configured: false,
        percentage: null,
        score_contribution: 0,
      })),
    };
  }

  const prelimActivities = MASTERY_ACTIVITY_ORDER.map((activityType) => {
    const matching = topics
      .map((t) => t.activities.find((a) => a.activity_type === activityType))
      .filter((a): a is ComputedActivityScore => Boolean(a && a.is_configured && a.ratio !== null));
    const isConfigured = matching.length > 0;
    const ratio = isConfigured
      ? matching.reduce((sum, a) => sum + (a.ratio ?? 0), 0) / matching.length
      : null;
    return {
      activity_type: activityType,
      label: ACTIVITY_LABELS[activityType],
      weight: config.weights[activityType],
      is_configured: isConfigured,
      ratio,
      percentage: ratio === null ? null : Math.round(ratio * 100),
    };
  });

  const activeWeightSum = prelimActivities.reduce(
    (sum, a) => sum + (a.is_configured ? a.weight : 0),
    0,
  );
  const rawScore =
    activeWeightSum > 0
      ? prelimActivities.reduce(
          (sum, a) =>
            a.is_configured && a.ratio !== null
              ? sum + a.ratio * 100 * (a.weight / activeWeightSum)
              : sum,
          0,
        )
      : 0;
  const score = round1(rawScore);
  const percentage = Math.round(score);
  const zone = deriveZoneFromScore(score, config.thresholds);
  const hasPendingConfig = topics.some((t) => t.has_pending_config);

  const activityScores = prelimActivities.map((a) => {
    const effectiveWeight = a.is_configured && activeWeightSum > 0 ? a.weight / activeWeightSum : 0;
    return {
      activity_type: a.activity_type,
      label: a.label,
      weight: a.weight,
      effective_weight: round4(effectiveWeight),
      is_configured: a.is_configured,
      percentage: a.percentage,
      score_contribution: a.ratio === null ? 0 : round1(a.ratio * 100 * effectiveWeight),
    };
  });

  const levelBars: ComputedLevelBar[] = MASTERY_LEVEL_ORDER.map((level) => {
    let completed = 0;
    let minRequired = 0;
    for (const topic of topics) {
      for (const activity of topic.activities) {
        const lvl = activity.levels.find((entry) => entry.level === level);
        if (lvl && lvl.min_required !== null && lvl.min_required > 0) {
          completed += Math.min(lvl.completed_count, lvl.min_required);
          minRequired += lvl.min_required;
        }
      }
    }
    const pct = minRequired > 0 ? Math.round(Math.max(0, Math.min(1, completed / minRequired)) * 100) : 0;
    return {
      level,
      completed,
      min_required: minRequired,
      percentage: pct,
      zone: deriveZoneFromScore(pct, config.thresholds),
    };
  });

  return {
    score,
    percentage,
    zone,
    has_pending_config: hasPendingConfig,
    active_weight_sum: round4(activeWeightSum),
    level_bars: levelBars,
    activity_scores: activityScores,
  };
}

export function computeCourseMastery(
  modules: { score: number; zone: ProgressZone; topicCount: number; hasPendingConfig: boolean }[],
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): ComputedCourseScore {
  const strategy = config.courseZoneStrategy;
  if (!modules.length) {
    return { score: 0, percentage: 0, zone: "red", strategy, has_pending_config: false };
  }

  const totalTopics = modules.reduce((sum, m) => sum + m.topicCount, 0);
  const rawScore =
    strategy === "weighted" && totalTopics > 0
      ? modules.reduce((sum, m) => sum + m.score * m.topicCount, 0) / totalTopics
      : modules.reduce((sum, m) => sum + m.score, 0) / modules.length;
  const score = round1(rawScore);
  const percentage = Math.round(score);
  const zone =
    strategy === "lowest"
      ? worstZone(modules.map((m) => m.zone))
      : deriveZoneFromScore(score, config.thresholds);
  const hasPendingConfig = modules.some((m) => m.hasPendingConfig);

  return {
    score,
    percentage,
    zone,
    strategy,
    has_pending_config: hasPendingConfig,
  };
}
