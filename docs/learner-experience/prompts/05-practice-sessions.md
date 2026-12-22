You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 05 — Add short, focused practice sessions

The existing live quiz assigns the full published bank to signed-in attempts. The audited topic advertised 50 questions. Practice and Test modes already exist, and practice can show explanations after checking. The server currently treats missing confidence as low when creating review items.

1. Inspect src/features/quiz/LiveQuiz.tsx, src/services/api/quizAdapter.ts, and the quiz RPCs in supabase/migrations. Check how saved attempts, question order, scoring, and review items work.
2. Add a quick practice option of about five questions and a topic practice option of about ten, capped by available content. Keep an explicitly selected full assessment. Explain the length and feedback timing before starting.
3. Select a stable question set per attempt, covering available concepts and appropriate difficulty. Save the selected IDs and resume the same set. Do not silently change existing attempts or leak answer keys.
4. Improve feedback with the explanation and relevant misconception. Show a useful next action after an incorrect answer. Treat an omitted confidence choice as unknown and create low-confidence review only for an explicit low choice. Preserve historical results.
5. Update the mock path and add local tests for small banks, stable resume, mode behavior, scoring, skipped confidence, and old attempts.

Acceptance criteria
- A learner can start and resume a short session with a clear question count.
- Full assessments remain available and existing attempts still load and grade correctly.
- Feedback explains the concept and confidence has an honest meaning.
- Selection and grading stay server-controlled in live mode.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
