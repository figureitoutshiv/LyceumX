import { challenges, questions } from "./fixtures";
import type { Challenge, Question } from "../types";
import { answerOptions } from "../services/api";

export const mcqHeaders = [
  "question_id",
  "stem",
  "question_type",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "correct_answer",
  "explanation",
  "concept_tag",
  "difficulty",
];
export const debugHeaders = [
  "challenge_id",
  "title",
  "concept_tag",
  "description",
  "expected",
  "starter_code",
  "reference_solution",
  "hints",
  "checks",
  "tests",
];
export function encodeCsv(rows: string[][]) {
  return rows
    .map((row) => row.map((v) => `"${v.replaceAll('"', '""')}"`).join(","))
    .join("\r\n");
}
export const mcqTemplate = encodeCsv([
  mcqHeaders,
  ...questions.slice(0, 6).map((q) => [
    q.id,
    q.stem,
    Array.isArray(q.answer) ? "multiple_select" : "single_choice",
    ...q.options,
    answerOptions(q.answer)
      .map((index) => String.fromCharCode(65 + index))
      .join("|"),
    q.explanation,
    q.concept,
    q.difficulty,
  ]),
]);
export const debuggingTemplate = encodeCsv([
  debugHeaders,
  ...challenges
    .slice(0, 2)
    .map((c) => [
      c.id,
      c.title,
      c.concept,
      c.description,
      c.expected,
      c.starter,
      c.solution,
      c.hints.join("|"),
      c.checks.join("|"),
      c.tests.join("|"),
    ]),
]);
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === ",") {
      row.push(cell);
      cell = "";
    } else if (!quoted && (c === "\n" || c === "\r")) {
      if (c === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (quoted) throw new Error("Unclosed quoted field in CSV.");
  row.push(cell);
  if (row.some((v) => v.trim())) rows.push(row);
  return rows;
}
export interface StagedRow {
  line: number;
  id: string;
  title: string;
  values: Record<string, string>;
  errors: string[];
  question?: Question;
  challenge?: Challenge;
}
export function normalizeCsvHeader(header: string, kind: "quiz" | "debug") {
  const key = header.trim().toLowerCase();
  const aliases: Record<string, string> = {
    id: kind === "quiz" ? "question_id" : "challenge_id",
    correct_option: "correct_answer",
    topic_subconcept: "concept_tag",
    concept: "concept_tag",
    type: "question_type",
  };
  return aliases[key] ?? key;
}

export function stageCsv(
  text: string,
  kind: "quiz" | "debug",
  mapping: Record<string, string> = {},
): StagedRow[] {
  const [header, ...data] = parseCsv(text);
  if (!header?.length) throw new Error("CSV is empty.");
  const expected = kind === "quiz" ? mcqHeaders : debugHeaders;
  const keys = header.map((v) => mapping[v] ?? normalizeCsvHeader(v, kind));
  const missing = expected.filter(
    (k) => !keys.includes(k) && k !== "question_type",
  );
  if (missing.length) throw new Error(`Missing columns: ${missing.join(", ")}`);
  const mapped = keys.filter((key) => expected.includes(key));
  if (new Set(mapped).size !== mapped.length)
    throw new Error("A schema field is mapped more than once.");
  const ids = new Set<string>();
  return data.map((row, index) => {
    const values = Object.fromEntries(
      keys.map((key, i) => [key, row[i]?.trim() ?? ""]),
    );
    const errors = expected
      .filter((k) => k !== "question_type" && !values[k])
      .map((k) => `${k} is required`);
    if (row.length !== keys.length)
      errors.push("Column count does not match header");
    const id = values[kind === "quiz" ? "question_id" : "challenge_id"];
    if (ids.has(id)) errors.push("Duplicate ID");
    ids.add(id);
    const staged: StagedRow = {
      line: index + 2,
      id,
      title: kind === "quiz" ? values.stem : values.title,
      values,
      errors,
    };
    if (kind === "quiz") {
      const type = (values.question_type || "single_choice")
        .toLowerCase()
        .replace(/[\s-]+/g, "_");
      const multi = [
        "multiple_select",
        "multi_select",
        "multiple",
        "multi",
      ].includes(type);
      if (
        !multi &&
        !["single_choice", "single", "single_select"].includes(type)
      )
        errors.push("Invalid question_type");
      const answers = (values.correct_answer || "")
        .toUpperCase()
        .split(/[|,;\s]+/)
        .filter(Boolean)
        .map((letter) => ["A", "B", "C", "D"].indexOf(letter));
      if (
        !answers.length ||
        answers.includes(-1) ||
        new Set(answers).size !== answers.length ||
        (!multi && answers.length !== 1) ||
        (multi && answers.length < 2)
      )
        errors.push(
          "Correct answer must contain valid distinct choices for the question type",
        );
      const difficultyMap: Record<string, Question["difficulty"]> = {
        easy: "Easy",
        foundational: "Easy",
        intermediate: "Intermediate",
        core: "Intermediate",
        advanced: "Advanced",
        challenge: "Advanced",
      };
      const difficulty = difficultyMap[(values.difficulty || "").toLowerCase()];
      if (!difficulty) errors.push("Invalid difficulty");
      staged.question = {
        id,
        stem: values.stem,
        options: [
          values.option_a,
          values.option_b,
          values.option_c,
          values.option_d,
        ],
        answer: multi ? answers : (answers[0] ?? -1),
        explanation: values.explanation,
        concept: values.concept_tag,
        difficulty: difficulty ?? "Intermediate",
      };
    } else {
      const checks = values.checks.split("|").filter(Boolean);
      const tests = values.tests.split("|").filter(Boolean);
      if (tests.length < 2) errors.push("At least two mock tests required");
      const normalized = values.reference_solution
        .replace(/#.*$/gm, "")
        .replace(/\s+/g, "");
      if (
        !checks.length ||
        !checks.every((check) => normalized.includes(check.replace(/\s+/g, "")))
      )
        errors.push("Reference solution fails simulated checks");
      staged.challenge = {
        id,
        title: values.title,
        concept: values.concept_tag,
        description: values.description,
        expected: values.expected,
        starter: values.starter_code,
        solution: values.reference_solution,
        hints: values.hints.split("|").filter(Boolean),
        checks: checks.map((c) => c.replace(/\s+/g, "")),
        tests,
      };
    }
    return staged;
  });
}
