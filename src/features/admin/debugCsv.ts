import { encodeCsv } from "../../mocks/csv";

export const debugRequiredHeaders = [
  "challenge_id",
  "title",
  "problem_description",
  "errored_code",
  "correct_code",
  "language",
  "dependency_profile",
  "entrypoint",
  "difficulty",
  "bug_type",
  "concept_tag",
  "hint_1",
  "test_cases",
  "solution_explanation",
];
export const debugOptionalHeaders = ["hint_2", "hint_3"];
export const debugCsvTemplate = encodeCsv([
  [...debugRequiredHeaders, ...debugOptionalHeaders],
  [
    "NB-DEBUG-EXAMPLE",
    "Fix the probability clamp",
    "Return the input bounded between zero and one.",
    "def clamp_probability(value):\n    return max(1, min(0, value))\n",
    "def clamp_probability(value):\n    return max(0, min(1, value))\n",
    "python",
    "python-stdlib-v1",
    "clamp_probability",
    "easy",
    "boundary_condition",
    "Probability bounds",
    "Consider which value max() should compare against.",
    JSON.stringify([
      {
        id: "visible-1",
        args: [0.4],
        expected: 0.4,
        visibility: "visible",
        atol: 1e-8,
      },
      { id: "visible-2", args: [-0.1], expected: 0, visibility: "visible" },
      { id: "hidden-1", args: [2], expected: 1, visibility: "hidden" },
    ]),
    "Clamp the lower bound at zero and upper bound at one.",
    "Apply the upper bound before the lower bound.",
    "",
  ],
]);

export function previewTestCounts(raw: string) {
  try {
    const tests: unknown = JSON.parse(raw);
    if (!Array.isArray(tests)) return null;
    let visible = 0,
      hidden = 0;
    for (const test of tests) {
      if (typeof test !== "object" || test === null) return null;
      if (test.visibility === "visible") visible++;
      else if (test.visibility === "hidden") hidden++;
      else return null;
    }
    return { visible, hidden };
  } catch {
    return null;
  }
}
