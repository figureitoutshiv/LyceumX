import { answerOptions, attemptQuestions, isCorrect, visibleAttempts } from "../../services/api";
import type { StudyCalendar, StudyTask } from "../../services/api/progressAdapter";
import type { MockState, Topic } from "../../types";

const dayMs = 86_400_000;
export const caseReadKey = (topic: Topic) => JSON.stringify([topic.id, topic.version]);

export function mockStudyCalendar(state: MockState, now: Date, timezone: string): StudyCalendar {
  const formatter = new Intl.DateTimeFormat("en", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  function dateKey(timestamp: number) {
    const parts = formatter.formatToParts(timestamp);
    return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-");
  }

  const today = dateKey(now.getTime());
  const dayStart = Date.parse(today + "T00:00:00Z");
  const day = (offset: number) => new Date(dayStart + offset * dayMs).toISOString().slice(0, 10);
  const timestamps = [
    ...visibleAttempts(state).filter(attempt => Object.values(attempt.answers).some(answer => answerOptions(answer).length))
      .map(attempt => attempt.completed),
    ...Object.values(state.firstCaseReads ?? {}),
    ...state.reviewRetries ?? [],
  ];
  const studied = new Set(timestamps.flatMap(timestamp => {
    const time = timestamp ? Date.parse(timestamp) : NaN;
    return time <= now.getTime() ? [dateKey(time)] : [];
  }));

  const studiedToday = studied.has(today);
  let offset = studiedToday ? 0 : -1;
  let streak = 0;
  while (studied.has(day(offset))) { streak++; offset--; }

  // Find the next local date boundary without assuming every local day is 24 hours.
  let before = now.getTime();
  let after = before + 2 * dayMs;
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (dateKey(middle) === today) before = middle;
    else after = middle;
  }

  return {
    study_date: today,
    next_midnight: new Date(after).toISOString(),
    studied_today: studiedToday,
    streak_days: streak,
    study_week: Array.from({ length: 7 }, (_, index) => {
      const date = day(index - 6);
      return { date, studied: studied.has(date) };
    }),
  };
}

export function mockNextTask(state: MockState, topics: Topic[], today: string): StudyTask | null {
  // The demo runner cannot grade debugging work, so its tasks use quizzes and cases.
  const attempts = visibleAttempts(state);
  const topicById = new Map(topics.map(topic => [topic.id, topic]));
  const courseTitles = new Map(state.courses.map(course => [course.id, course.title]));
  const task = (topic: Topic, kind: StudyTask["kind"], reason: string, path: string | null): StudyTask =>
    ({ topic_id: topic.id, title: topic.title, kind, reason, path });
  const currentQuiz = (topic: Topic) => state.live[topic.id]?.questions ?? [];

  const unfinished = attempts.flatMap(attempt => {
    const topic = topicById.get(attempt.topicId);
    if (!topic || attempt.completed || (attempt.releaseVersion && attempt.releaseVersion !== topic.version)) return [];
    return [{ at: attempt.updatedAt ?? attempt.started, task: task(topic, "resume_quiz",
      "You have an unfinished quiz.", `/topics/${topic.id}/quiz/run/${attempt.id}`) }];
  });
  unfinished.sort((left, right) => right.at.localeCompare(left.at)
    || (left.task.path ?? "").localeCompare(right.task.path ?? ""));
  if (unfinished.length) return unfinished[0].task;

  const reviews = state.review.filter(item => item.due <= today)
    .sort((left, right) => left.due.localeCompare(right.due) || left.id.localeCompare(right.id));
  for (const item of reviews) {
    const topic = topicById.get(item.topicId);
    if (!topic) continue;
    if (item.activity === "quiz" && currentQuiz(topic).some(question => question.id === item.itemId)) {
      return task(topic, "review", "This review is due.", `/review?item=${encodeURIComponent(item.id)}`);
    }
  }

  const gaps = new Map<string, { topic: Topic; concept: string; misses: number; latest: string }>();
  for (const attempt of attempts) {
    const topic = topicById.get(attempt.topicId);
    if (!topic || !attempt.completed || (attempt.releaseVersion && attempt.releaseVersion !== topic.version)) continue;
    const bank = currentQuiz(topic);
    for (const question of attemptQuestions(state, attempt)) {
      if (!bank.some(current => current.id === question.id) || isCorrect(question, attempt.answers[question.id])) continue;
      const key = JSON.stringify([topic.id, question.concept]);
      const gap = gaps.get(key) ?? { topic, concept: question.concept, misses: 0, latest: attempt.completed };
      gap.misses++;
      if (attempt.completed > gap.latest) gap.latest = attempt.completed;
      gaps.set(key, gap);
    }
  }
  const gap = [...gaps.values()].filter(item => item.misses >= 2)
    .sort((a, b) => b.misses - a.misses || b.latest.localeCompare(a.latest)
      || a.topic.id.localeCompare(b.topic.id) || a.concept.localeCompare(b.concept))[0];
  if (gap) return task(gap.topic, "practice", `You missed ${gap.misses} answers on ${gap.concept}.`, null);

  const started = new Set([
    ...attempts.map(attempt => attempt.topicId),
    ...state.read,
    ...topics.filter(topic => state.firstCaseReads?.[caseReadKey(topic)]).map(topic => topic.id),
    ...Object.keys(state.debug),
  ]);
  const sorted = [...topics].sort((left, right) => Number(started.has(left.id)) - Number(started.has(right.id))
    || (courseTitles.get(left.courseId) ?? "").localeCompare(courseTitles.get(right.courseId) ?? "")
    || left.title.localeCompare(right.title) || left.id.localeCompare(right.id));
  for (const topic of sorted) {
    const reason = started.has(topic.id) ? "Revisit a topic with more practice." : "This is the next available topic in your library.";
    if (currentQuiz(topic).length) return task(topic, "practice", reason, null);
    if (topic.caseMinutes && !state.read.includes(topic.id) && !state.firstCaseReads?.[caseReadKey(topic)]) {
      return task(topic, "case", started.has(topic.id) ? "You have a case study left to read." : reason, `/topics/${topic.id}/case`);
    }
  }
  return null;
}
