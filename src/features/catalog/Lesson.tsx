import { useId, useState } from "react";
import { Button, Card } from "../../components/ui";
import { SafeMarkdown } from "../industry/CaseArticle";
import type { Json } from "../../lib/supabase/database.types";
import type { Lesson, LessonQuickCheck } from "../../types";

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

// Tolerates old or partial lesson payloads: anything missing simply does not render.
export function readLesson(raw: Json | unknown): Lesson | null {
  const value = object(raw);
  const example = object(value.example);
  const check = object(value.quick_check);
  const options = Array.isArray(check.options)
    ? check.options.filter((option): option is string => typeof option === "string")
    : [];
  const lesson: Lesson = {
    problem: text(value.problem),
    explanation: text(value.explanation),
    example: {
      title: text(example.title),
      body: text(example.body),
      takeaway: text(example.takeaway) || undefined,
    },
    quick_check: {
      question: text(check.question),
      options,
      correct: typeof check.correct === "number" ? check.correct : Number.NaN,
      explanation: text(check.explanation),
    },
  };
  return lesson.problem ||
    lesson.explanation ||
    lesson.example.body ||
    lesson.quick_check.question
    ? lesson
    : null;
}

function QuickCheck({ check }: { check: LessonQuickCheck }) {
  const name = useId();
  const [choice, setChoice] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const hasKey =
    Number.isInteger(check.correct) &&
    check.correct >= 0 &&
    check.correct < check.options.length;
  if (!check.question || !hasKey) return null;
  const right = choice === check.correct;
  return (
    <div className="stack">
      <h3>Quick check</h3>
      <p>{check.question}</p>
      <div className="stack">
        {check.options.map((option, i) => (
          <label className="answer" key={i}>
            <input
              type="radio"
              name={name}
              checked={choice === i}
              disabled={checked}
              onChange={() => setChoice(i)}
            />
            <span>
              {String.fromCharCode(65 + i)}. {option}
            </span>
          </label>
        ))}
      </div>
      {!checked ? (
        <Button disabled={choice === null} onClick={() => setChecked(true)}>
          Check answer
        </Button>
      ) : (
        <div
          className={`notice ${right ? "notice-success" : "notice-error"}`}
          role="status"
        >
          <strong>{right ? "Correct." : "Not quite."}</strong>{" "}
          {check.explanation}
          <div className="row">
            <Button
              variant="secondary"
              onClick={() => {
                setChecked(false);
                setChoice(null);
              }}
            >
              Try again
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function LessonPanel({
  lesson,
  objectives = [],
}: {
  lesson?: Lesson | null;
  objectives?: string[];
}) {
  return (
    <Card>
      <div className="stack">
        <h2>Lesson</h2>
        {objectives.length > 0 && (
          <div>
            <h3>What you will learn</h3>
            <ul>
              {objectives.map((objective) => (
                <li key={objective}>{objective}</li>
              ))}
            </ul>
          </div>
        )}
        {lesson ? (
          <>
            {lesson.problem && (
              <div>
                <h3>The problem</h3>
                <SafeMarkdown>{lesson.problem}</SafeMarkdown>
              </div>
            )}
            {lesson.explanation && (
              <div>
                <h3>Explanation</h3>
                <SafeMarkdown>{lesson.explanation}</SafeMarkdown>
              </div>
            )}
            {lesson.example.body && (
              <div>
                <h3>
                  Worked example
                  {lesson.example.title ? `: ${lesson.example.title}` : ""}
                </h3>
                <SafeMarkdown>{lesson.example.body}</SafeMarkdown>
                {lesson.example.takeaway && (
                  <p className="muted">
                    <strong>Takeaway:</strong> {lesson.example.takeaway}
                  </p>
                )}
              </div>
            )}
            <QuickCheck check={lesson.quick_check} />
          </>
        ) : (
          <div>
            <h3>No written lesson yet</h3>
            <p className="muted">
              This topic has no written lesson. Use the lecture notes and the
              activities below to keep learning.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}
