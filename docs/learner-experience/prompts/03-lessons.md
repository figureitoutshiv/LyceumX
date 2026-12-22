You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 03 — Teach the concept inside the topic

The topic page in src/features/catalog/Catalog.tsx currently offers a summary, a lecture link, and activity cards. Without a lecture URL, Watch lecture expands a summary and objectives. Learners need a short explanation, a worked example, and a useful starting action.

1. Inspect the current topic schema, faculty editing flow, publication preview, and mock fixtures. Reuse existing content structures where they fit.
2. Add a versioned, readable lesson experience with learning objectives, prerequisites, a concrete problem, an explanation, a worked example, and a quick check. Support missing lesson content with an honest fallback.
3. Extend faculty editing and preview so instructors can author and review the lesson. If the database needs changes, add a migration with appropriate permissions and public access limited to published content. Update types, adapters, and mock mode.
4. Build one coherent example topic end to end. Prefer the aligned topic from step 02. For Linear Regression, a delivery-time example can show inputs, predictions, and errors. For Naive Bayes, use a clearly labeled email classification example. Include accurate content and avoid invented claims about real organizations.
5. Give learners a clear lesson entry and links to related practice, debugging, and cases. Keep optional lecture links available.

Acceptance criteria
- A guest can read a complete published lesson without signing in.
- The worked example and quick check teach the same objectives as the linked activities.
- Faculty can preview and publish the lesson through the existing versioned workflow.
- Missing content, loading, errors, keyboard use, and mobile layouts have sensible states.
- Tests cover published visibility, draft protection, and the example content path.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
