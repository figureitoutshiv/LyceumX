You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 07 — Make progress and recommendations meaningful

The current dashboard recommendation in the progress SQL orders topics alphabetically. Quiz submission counts as activity completion regardless of score. Debug completion can include reviewing a reference solution. The backend already tracks independent and assisted passes, review items, and concept accuracy.

1. Inspect src/features/progress/LiveProgress.tsx, src/services/api/progressAdapter.ts, and the progress and debugging SQL functions. Preserve existing historical data.
2. Separate activity completion from evidence of understanding. Show quiz score and sample size, independent solves, assisted solves, and solutions reviewed with clear labels. Avoid invented mastery percentages.
3. Recommend the next useful action using transparent rules. Resume unfinished work first, then consider due reviews and repeated concept errors, then the next course topic. Fall back to a published topic for new learners. Show the reason and link to the actual destination.
4. Give empty states a useful action. Ensure course and date filters reflect the displayed data and clarify when there is too little evidence for a conclusion.
5. Test new learners, unfinished attempts, due reviews, low scores, assisted solutions, changed releases, and user isolation. Update mock behavior where applicable.

Acceptance criteria
- Recommendations have a visible reason backed by the learner's actual history.
- A submitted quiz and a viewed solution are labeled accurately.
- Independent and assisted work remain distinguishable.
- Local tests cover recommendation order, completion semantics, and empty data.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
