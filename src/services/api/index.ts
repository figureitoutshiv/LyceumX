import type {
  Answer,
  Challenge,
  DebugWork,
  MockState,
  Question,
  QuizAttempt,
} from "../../types";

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

export function simulateDebug(
  challenge: Challenge,
  code: string,
  submitted: boolean,
  prior: DebugWork,
): DebugWork {
  if (!submitted && prior.submitted && prior.code === code) return prior;
  const normalized = code.replace(/#.*$/gm, "").replace(/\s+/g, "");
  const correct = challenge.checks.every((check) => normalized.includes(check));
  return {
    ...prior,
    code,
    submitted,
    ran: true,
    passed: correct
      ? submitted
        ? challenge.tests.length
        : 2
      : normalized.includes("def")
        ? 1
        : 0,
  };
}

export function downloadFile(name: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
