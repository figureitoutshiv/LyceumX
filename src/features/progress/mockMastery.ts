import type {
  Course,
  MasteryActivityType,
  MasteryConfig,
  MasteryLevel,
  MockState,
  Topic,
} from "../../types";
import { attemptQuestions, isCorrect, visibleAttempts } from "../../services/api";
import type {
  CourseMasteryData,
  MasteryChecklistItem,
  MasterySummaryData,
  ModuleMasteryData,
  TopicMasteryData,
} from "../../services/api/progressAdapter";
import {
  buildDefaultChecklistKeys,
  DEFAULT_MASTERY_CONFIG,
  DEFAULT_MIN_CRITERIA,
  difficultyToLevel,
  MASTERY_ACTIVITY_ORDER,
  MASTERY_LEVEL_ORDER,
} from "./masteryConfig";
import {
  computeCourseMastery,
  computeModuleMastery,
  computeTopicMastery,
  deriveZoneFromScore,
  type RawLevelInput,
} from "./masteryScoring";

export function checklistCompositeKey(
  activityType: MasteryActivityType,
  level: MasteryLevel,
  itemKey: string,
): string {
  return `${activityType}:${level}:${itemKey}`;
}

function getTopicCriteria(
  state: MockState,
  topicId: string,
  activityType: MasteryActivityType,
  level: MasteryLevel,
) {
  const custom = state.activityCriteria?.[topicId]?.find(
    (entry) => entry.activityType === activityType && entry.level === level,
  );
  if (custom) {
    return { minRequired: custom.minRequired, totalAvailable: custom.totalAvailable };
  }
  return DEFAULT_MIN_CRITERIA[activityType][level];
}

function buildMockTopicInputs(
  state: MockState,
  topic: Topic,
): {
  raw: Record<MasteryActivityType, RawLevelInput[]>;
  checklists: Record<MasteryActivityType, Record<MasteryLevel, MasteryChecklistItem[]>>;
} {
  // MCQ: distinct questions answered & correct grouped by difficulty -> level.
  const mcqAnswered = new Map<MasteryLevel, Set<string>>();
  const mcqCorrect = new Map<MasteryLevel, Set<string>>();
  for (const level of MASTERY_LEVEL_ORDER) {
    mcqAnswered.set(level, new Set());
    mcqCorrect.set(level, new Set());
  }
  for (const attempt of visibleAttempts(state)) {
    if (attempt.topicId !== topic.id) continue;
    for (const question of attemptQuestions(state, attempt)) {
      const answer = attempt.answers[question.id];
      if (answer === undefined || answer === null) continue;
      if (Array.isArray(answer) && !answer.length) continue;
      const level = difficultyToLevel(question.difficulty);
      mcqAnswered.get(level)!.add(question.id);
      if (isCorrect(question, answer)) {
        mcqCorrect.get(level)!.add(question.id);
      }
    }
  }

  // Debugging: passing challenges grouped by difficulty (mock challenges don't carry difficulty -> default L0).
  const debugCounts: Record<MasteryLevel, { total: number; independent: number; assisted: number }> = {
    "0": { total: 0, independent: 0, assisted: 0 },
    "1": { total: 0, independent: 0, assisted: 0 },
    X: { total: 0, independent: 0, assisted: 0 },
  };
  const challenges = state.live[topic.id]?.challenges ?? [];
  for (const challenge of challenges) {
    const work = state.debug[topic.id]?.[challenge.id];
    if (work?.submitted && work.passed === challenge.tests.length) {
      debugCounts["0"].total += 1;
      if (work.assisted) debugCounts["0"].assisted += 1;
      else debugCounts["0"].independent += 1;
    }
  }

  // Manual checklists for Case Study & Interview Questions.
  const storedChecks = state.checklistItems?.[topic.id] ?? {};
  const checklists: Record<MasteryActivityType, Record<MasteryLevel, MasteryChecklistItem[]>> = {
    quiz: { "0": [], "1": [], X: [] },
    debug: { "0": [], "1": [], X: [] },
    industry: { "0": [], "1": [], X: [] },
    interview: { "0": [], "1": [], X: [] },
  };

  for (const activityType of ["industry", "interview"] as const) {
    for (const level of MASTERY_LEVEL_ORDER) {
      const crit = getTopicCriteria(state, topic.id, activityType, level);
      const count = crit.totalAvailable ?? crit.minRequired ?? 0;
      const keys = buildDefaultChecklistKeys(activityType, level, count);
      const items = keys.map((itemKey) => {
        const checked = Boolean(storedChecks[checklistCompositeKey(activityType, level, itemKey)]);
        return { item_key: itemKey, completed: checked, completed_at: checked ? new Date().toISOString() : null };
      });
      // Backward compatibility: if the student marked the topic case study as read, ensure 1 L0 item counts.
      if (
        activityType === "industry" &&
        level === "0" &&
        state.read.includes(topic.id) &&
        items.length > 0 &&
        !items.some((item) => item.completed)
      ) {
        items[0] = { ...items[0], completed: true, completed_at: new Date().toISOString() };
      }
      checklists[activityType][level] = items;
    }
  }

  const raw: Record<MasteryActivityType, RawLevelInput[]> = {
    quiz: MASTERY_LEVEL_ORDER.map((level) => {
      const crit = getTopicCriteria(state, topic.id, "quiz", level);
      return {
        level,
        completedCount: mcqAnswered.get(level)!.size,
        correctCount: mcqCorrect.get(level)!.size,
        minRequired: crit.minRequired,
        totalAvailable: crit.totalAvailable,
      };
    }),
    debug: MASTERY_LEVEL_ORDER.map((level) => {
      const crit = getTopicCriteria(state, topic.id, "debug", level);
      return {
        level,
        completedCount: debugCounts[level].total,
        correctCount: debugCounts[level].total,
        independentCount: debugCounts[level].independent,
        assistedCount: debugCounts[level].assisted,
        minRequired: crit.minRequired,
        totalAvailable: crit.totalAvailable,
      };
    }),
    industry: MASTERY_LEVEL_ORDER.map((level) => {
      const crit = getTopicCriteria(state, topic.id, "industry", level);
      const completed = checklists.industry[level].filter((item) => item.completed).length;
      return {
        level,
        completedCount: completed,
        correctCount: completed,
        minRequired: crit.minRequired,
        totalAvailable: crit.totalAvailable,
      };
    }),
    interview: MASTERY_LEVEL_ORDER.map((level) => {
      const crit = getTopicCriteria(state, topic.id, "interview", level);
      const completed = checklists.interview[level].filter((item) => item.completed).length;
      return {
        level,
        completedCount: completed,
        correctCount: completed,
        minRequired: crit.minRequired,
        totalAvailable: crit.totalAvailable,
      };
    }),
  };

  return { raw, checklists };
}

function findPublishedTopic(state: MockState, topicId: string): { topic: Topic; course: Course; moduleTitle: string } | null {
  const topic = state.topics.find((t) => (t.id === topicId || t.slug === topicId) && t.status === "published");
  if (!topic) return null;
  const course = state.courses.find((c) => c.id === topic.courseId && c.status === "published");
  if (!course) return null;
  const mod = course.modules.find((m) => m.id === topic.moduleId);
  if (!mod) return null;
  return { topic, course, moduleTitle: mod.title };
}

export function getMockTopicMastery(
  state: MockState,
  topicId: string,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): TopicMasteryData | null {
  const found = findPublishedTopic(state, topicId);
  if (!found) return null;
  const { topic, course, moduleTitle } = found;
  const { raw, checklists } = buildMockTopicInputs(state, topic);
  const computed = computeTopicMastery(raw, config);

  return {
    topic_id: topic.id,
    course_id: course.id,
    course_slug: course.id,
    course_title: course.title,
    module_id: topic.moduleId,
    module_title: moduleTitle,
    title: topic.title,
    slug: topic.slug ?? topic.id,
    is_done: computed.is_done,
    has_pending_config: computed.has_pending_config,
    score: computed.score,
    percentage: computed.percentage,
    zone: computed.zone,
    weights: config.weights,
    active_weight_sum: computed.active_weight_sum,
    thresholds: config.thresholds,
    card_options: config.cardOptions,
    activities: computed.activities.map((activity) => ({
      activity_type: activity.activity_type,
      label: activity.label,
      weight: activity.weight,
      effective_weight: activity.effective_weight,
      is_configured: activity.is_configured,
      met: activity.met,
      percentage: activity.percentage,
      score_contribution: activity.score_contribution,
      completed_total: activity.completed_total,
      min_required_total: activity.min_required_total,
      pool_total: activity.pool_total,
      correct_total: activity.correct_total,
      independent_total: activity.independent_total,
      assisted_total: activity.assisted_total,
      levels: activity.levels.map((level) => ({
        level: level.level,
        label: level.label,
        completed_count: level.completed_count,
        correct_count: level.correct_count,
        independent_count: level.independent_count,
        assisted_count: level.assisted_count,
        min_required: level.min_required,
        total_available: level.total_available,
        percentage: level.percentage,
        met: level.met,
        status: level.status,
        checklist_items: checklists[activity.activity_type][level.level],
      })),
    })),
  };
}

export function getMockModuleMastery(
  state: MockState,
  courseId: string,
  moduleId: string,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): ModuleMasteryData | null {
  const course = state.courses.find((c) => c.id === courseId && c.status === "published");
  if (!course) return null;
  const mod = course.modules.find((m) => m.id === moduleId);
  if (!mod) return null;

  const moduleTopics = state.topics
    .filter((t) => t.courseId === course.id && t.moduleId === moduleId && t.status === "published")
    .sort((a, b) => a.order - b.order);

  const computedList = moduleTopics.map((topic) => ({
    topic,
    computed: computeTopicMastery(buildMockTopicInputs(state, topic).raw, config),
  }));
  const modScore = computeModuleMastery(
    computedList.map((item) => item.computed),
    config,
  );

  return {
    module_id: mod.id,
    title: mod.title,
    course_id: course.id,
    course_slug: course.id,
    course_title: course.title,
    score: modScore.score,
    percentage: modScore.percentage,
    zone: modScore.zone,
    has_pending_config: modScore.has_pending_config,
    weights: config.weights,
    active_weight_sum: modScore.active_weight_sum,
    level_bars: modScore.level_bars,
    activity_scores: modScore.activity_scores,
    topics: computedList.map(({ topic, computed }) => {
      const configured = computed.activities.filter((a) => a.is_configured);
      const levelBars = MASTERY_LEVEL_ORDER.map((level) => {
        let completed = 0;
        let minReq = 0;
        for (const a of computed.activities) {
          const lvl = a.levels.find((entry) => entry.level === level);
          if (lvl && lvl.min_required !== null && lvl.min_required > 0) {
            completed += Math.min(lvl.completed_count, lvl.min_required);
            minReq += lvl.min_required;
          }
        }
        const pct = minReq > 0 ? Math.round((completed / minReq) * 100) : 0;
        return {
          level,
          completed,
          min_required: minReq,
          percentage: pct,
          zone: deriveZoneFromScore(pct, config.thresholds),
        };
      });
      return {
        topic_id: topic.id,
        slug: topic.slug ?? topic.id,
        title: topic.title,
        is_done: computed.is_done,
        has_pending_config: computed.has_pending_config,
        score: computed.score,
        percentage: computed.percentage,
        zone: computed.zone,
        level_bars: levelBars,
        completed_activities: configured.filter((a) => a.met === true).length,
        total_activities: configured.length,
      };
    }),
  };
}

export function getMockCourseMastery(
  state: MockState,
  courseId: string,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): CourseMasteryData | null {
  const course = state.courses.find((c) => c.id === courseId && c.status === "published");
  if (!course) return null;

  const moduleEntries = course.modules
    .map((mod) => getMockModuleMastery(state, course.id, mod.id, config))
    .filter((entry): entry is ModuleMasteryData => Boolean(entry && entry.topics.length > 0));

  const courseScore = computeCourseMastery(
    moduleEntries.map((m) => ({
      score: m.score,
      zone: m.zone,
      topicCount: m.topics.length,
      hasPendingConfig: m.has_pending_config,
    })),
    config,
  );

  return {
    course_id: course.id,
    course_slug: course.id,
    title: course.title,
    score: courseScore.score,
    percentage: courseScore.percentage,
    zone: courseScore.zone,
    strategy: courseScore.strategy,
    has_pending_config: courseScore.has_pending_config,
    topics_done: moduleEntries.reduce(
      (sum, m) => sum + m.topics.filter((t) => t.is_done).length,
      0,
    ),
    topics_total: moduleEntries.reduce((sum, m) => sum + m.topics.length, 0),
    modules: moduleEntries.map((m) => ({
      module_id: m.module_id,
      title: m.title,
      topic_count: m.topics.length,
      topics_done: m.topics.filter((t) => t.is_done).length,
      score: m.score,
      percentage: m.percentage,
      zone: m.zone,
      has_pending_config: m.has_pending_config,
      level_bars: m.level_bars,
    })),
  };
}

export function getMockMasterySummary(
  state: MockState,
  enrolledCourseIds?: string[],
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): MasterySummaryData {
  const courses = state.courses.filter(
    (c) => c.status === "published" && (!enrolledCourseIds || enrolledCourseIds.includes(c.id)),
  );
  const courseData = courses
    .map((c) => getMockCourseMastery(state, c.id, config))
    .filter((entry): entry is CourseMasteryData => Boolean(entry));

  const topics: MasterySummaryData["topics"] = [];
  for (const course of courses) {
    const courseTopics = state.topics.filter((t) => t.courseId === course.id && t.status === "published");
    for (const topic of courseTopics) {
      const computed = computeTopicMastery(buildMockTopicInputs(state, topic).raw, config);
      topics.push({
        topic_id: topic.id,
        module_id: topic.moduleId,
        course_id: course.id,
        course_slug: course.id,
        title: topic.title,
        percentage: computed.percentage,
        score: computed.score,
        zone: computed.zone,
        is_done: computed.is_done,
        has_pending_config: computed.has_pending_config,
      });
    }
  }

  return {
    strategy: config.courseZoneStrategy,
    courses: courseData.map((c) => ({
      course_id: c.course_id,
      course_slug: c.course_slug,
      title: c.title,
      score: c.score,
      percentage: c.percentage,
      zone: c.zone,
      topics_done: c.topics_done,
      topics_total: c.topics_total,
      has_pending_config: c.has_pending_config,
    })),
    topics,
  };
}

export function toggleMockChecklistItem(
  state: MockState,
  topicId: string,
  activityType: "industry" | "interview",
  level: MasteryLevel,
  itemKey: string,
  completed: boolean,
): MockState {
  if (!MASTERY_ACTIVITY_ORDER.includes(activityType)) return state;
  const currentTopicChecks = state.checklistItems?.[topicId] ?? {};
  const composite = checklistCompositeKey(activityType, level, itemKey);
  return {
    ...state,
    checklistItems: {
      ...(state.checklistItems ?? {}),
      [topicId]: {
        ...currentTopicChecks,
        [composite]: completed,
      },
    },
  };
}
