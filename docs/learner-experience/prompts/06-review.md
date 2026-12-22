You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 06 — Turn review into a targeted learning loop

The live review queue records a question ID or debugging challenge ID, but its quiz Open activity link leads to the general quiz setup. Mark reviewed advances the schedule without asking a question. Relevant code includes src/features/progress/LiveProgress.tsx and the review functions in migration 20261221000006_progress_review_analytics.sql.

1. Inspect the current queue, ownership checks, schedule, and available attempt history. Reuse the existing review item identity and source version.
2. Add a focused review screen for the specific quiz question or debugging challenge. Show the learner's previous response when available, allow a new attempt, and explain the result. Keep private answers and other learners' data protected.
3. Link queue items and progress recommendations directly to this screen. Support archived or replaced releases with a clear fallback to the current topic.
4. Advance the review schedule after a meaningful review action. Retain explicit snooze and dismiss controls. If self-marking remains available, label it clearly and do not represent it as a correct answer.
5. Preserve existing review records and add local tests for due and upcoming items, repeated actions, ownership, correct and incorrect retries, and old versions.

Acceptance criteria
- Opening a quiz review item shows the specific missed question.
- A learner can retry and receive an explanation before the next review is scheduled.
- A debugging review opens the intended challenge.
- Snooze, dismiss, and scheduling work without duplicate or cross-user updates.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
