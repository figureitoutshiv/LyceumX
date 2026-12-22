You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 09 — Improve the Python debugging experience

LyceumX already has a Python editor, saved drafts, visible tests, hidden tests, hints, reference solutions, and a protected runner. Guests currently see a sign-in gate. The backend distinguishes independent passes, assisted passes, and solution review.

1. Inspect src/features/debug/LiveDebug.tsx, Debug.tsx, src/services/api/debugAdapter.ts, the debug SQL, and runner documentation. Check how draft saving, execution, and assistance work.
2. Introduce each challenge with the expected behavior, a small example, and a clear description of the bug to investigate. Link relevant lesson concepts. Offer a read-only example or preview for guests without exposing private tests or solutions.
3. Make Run, Submit, hints, and results understandable. Show visible input, expected output, actual output, and useful error guidance. Explain hidden-test summaries without exposing hidden inputs.
4. Make assistance and reference viewing transparent. Preserve separate independent, assisted, and solution-reviewed outcomes. Keep unsaved edits, retry, reset, and runner-unavailable states clear.
5. Improve editor keyboard and mobile usability where needed. Preserve runner isolation, authorization, and existing drafts. Add tests for save failures, hints, results, and permissions.

Acceptance criteria
- A learner can understand the task, test a fix, and interpret a failing visible test.
- A guest can see enough of the activity to decide whether to sign in.
- Assistance and solution review have clear labels and accurate progress effects.
- Runner failure leaves the learner's draft available and explains how to retry.
- Hidden tests and reference solutions remain protected.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
