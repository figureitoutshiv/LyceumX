import { encodeCsv } from "../../mocks/csv";

export const requiredHeaders = [
  "question_id",
  "question",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "correct_option",
  "explanation",
  "concept_tag",
  "difficulty",
  "question_type",
];
export const optionalHeaders = [
  "common_misconception",
  "lecture_timestamp_seconds",
  "code_snippet",
];
export const blueprintTemplate = encodeCsv([
  [...requiredHeaders, ...optionalHeaders],
  [
    "NB-EXAMPLE-01",
    "What assumption enables Naive Bayes to factor the likelihood?",
    "Independent labels",
    "Conditional independence of features",
    "Uniform features",
    "Equal class sizes",
    "B",
    "Features are conditionally independent given the class.",
    "Conditional independence",
    "easy",
    "reasoning",
    "Unconditional independence is a stronger claim.",
    "240",
    "",
  ],
]);

/** Parse CSV records, preserving empty cells, quoted newlines and invalid row widths. */
export function parseCsvRecords(text: string): {
  headers: string[];
  rows: string[][];
} {
  const input = text.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let record: string[] = [],
    cell = "";
  let state: "start" | "plain" | "quoted" | "closed" = "start";
  const finishCell = () => {
    record.push(cell);
    cell = "";
    state = "start";
  };
  const finishRecord = () => {
    finishCell();
    records.push(record);
    record = [];
  };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (state === "quoted") {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else state = "closed";
      } else cell += ch;
    } else if (ch === ",") finishCell();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      finishRecord();
    } else if (ch === '"' && state === "start") state = "quoted";
    else if (ch === '"' || state === "closed")
      throw new Error(
        `Malformed quoted field in CSV record ${records.length + 1}.`,
      );
    else {
      cell += ch;
      state = "plain";
    }
  }
  if (state === "quoted")
    throw new Error(
      `Unclosed quoted field in CSV record ${records.length + 1}.`,
    );
  if (record.length || cell || state === "closed") finishRecord();
  const [headers, ...rows] = records;
  if (!headers?.length) throw new Error("CSV is empty.");
  return { headers, rows };
}
