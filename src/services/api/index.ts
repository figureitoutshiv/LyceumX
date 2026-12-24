import type { Answer, MockState, Question, QuizAttempt, QuizMode, Topic } from "../../types";

export function answerOptions(answer?: Answer | null): number[] {
  return answer == null ? [] : Array.isArray(answer) ? answer : [answer];
}

export function isCorrect(question: Question, answer?: Answer | null) {
  const expected = answerOptions(question.answer);
  const selected = answerOptions(answer);
  return (
    selected.length === expected.length &&
    expected.every((index) => selected.includes(index))
  );
}

export function chooseAnswer(
  question: Question,
  previous: Answer | null | undefined,
  index: number,
): Answer {
  if (!Array.isArray(question.answer)) return index;
  const selected = answerOptions(previous);
  return selected.includes(index)
    ? selected.filter((value) => value !== index)
    : [...selected, index];
}

export function displayAnswer(question: Question, answer?: Answer) {
  return (
    answerOptions(answer)
      .map((index) => question.options[index])
      .filter(Boolean)
      .join(" · ") || "Unanswered"
  );
}

export function visibleAttempts(state: MockState) {
  return state.attempts.filter(
    (attempt) => Boolean(attempt.guest) === !state.user,
  );
}

export function createMockQuizAttempt(
  state: MockState, topic: Topic, size: number, mode: QuizMode, timed: boolean,
): QuizAttempt {
  const questions = (state.live[topic.id]?.questions ?? []).slice(0, state.user ? size : 3);
  return {
    id: crypto.randomUUID(),
    topicId: topic.id,
    mode,
    questionIds: questions.map(question => question.id),
    questions,
    releaseVersion: topic.version,
    guest: !state.user,
    answers: {},
    confidence: {},
    flags: [],
    index: 0,
    started: new Date().toISOString(),
    timed,
  };
}

export function attemptQuestions(state: MockState, attempt: QuizAttempt) {
  return (
    attempt.questions ??
    (state.live[attempt.topicId]?.questions ?? []).filter((question) =>
      attempt.questionIds.includes(question.id),
    )
  );
}

export async function mockRequest<T>(
  settings: MockState["settings"],
  operation: () => T,
): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, settings.delay));
  if (settings.fail)
    throw new Error(
      "The mock service is unavailable. Turn off simulated errors and try again.",
    );
  return operation();
}

export function downloadFile(name: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
