You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 01 — Establish a reliable baseline

The earlier audit found a public Linear Regression page under a naive-bayes slug, probability prerequisites, a Linear Regression quiz, and a Naive Bayes case study. The checked-in seed describes Naive Bayes. The homepage hardcodes an Open Naive Bayes link. The live guest sample has no graded feedback. Treat the audit as evidence to verify in the current environment.

1. Inventory the public and signed-in learner paths, faculty publishing, data versions, and mock versus Supabase behavior. Start with src/features/catalog, quiz, debug, industry, progress, admin, src/layouts/Shells.tsx, src/services/api, and supabase/migrations.
2. Record the observed baseline in docs/learner-experience/STATUS.md. Separate source findings, live observations, assumptions, and untested authenticated behavior.
3. Run existing local checks. Inspect the setup for pnpm test:progress and the SQL tests before running them. Add focused regression coverage for content alignment, guest behavior, review routing, and completion semantics where the existing test infrastructure permits. Record gaps for later steps.
4. Document a safe way to run the site in mock mode and, if configured, against a disposable Supabase environment. Do not print environment values.

Acceptance criteria
- The baseline names the relevant routes, data sources, and existing tests.
- Checks are reproducible and failures or unavailable environments are recorded.
- Regression cases describe the observed problems and distinguish existing failures from passing checks.
- No production data is changed.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
