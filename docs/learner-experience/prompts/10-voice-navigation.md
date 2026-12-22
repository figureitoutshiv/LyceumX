You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 10 — Rewrite learner-facing copy and simplify navigation

The audit found generic phrases such as Learn it. Debug it. Apply it., Give MCQ test, Fix errors, and Real-life use. Topic activity cards have similar visual weight. The shared shell includes hardcoded term and track labels. Published badges describe the publisher's state when learners need their own next action.

1. Inspect src/features/catalog/Catalog.tsx, src/layouts/Shells.tsx, shared UI components, and learner pages. Review actual content added in steps 03–09.
2. Rewrite learner-facing language in plain, specific terms. Use actions such as Start lesson, Practice 5 questions, Debug Python, and Read case study when they match the destination. Include topic-specific descriptions and accurate sign-in requirements.
3. Give the topic page one clear next action based on available content and learner state. Keep alternate paths discoverable. Link to the current lesson, practice, debug, and case without losing topic context.
4. Update the landing page and library to show who the platform helps and what a learner can do. Use actual published titles and counts. Remove or derive hardcoded term and track labels when no data supports them.
5. Ensure back links resolve to the correct topic across courses, including duplicate slugs where possible. Give signed-out navigation useful destinations and clear sign-in explanations. Keep faculty terminology separate from learner terminology.

Acceptance criteria
- Copy matches the current subject, activity, and available actions.
- A first-time learner can identify where to begin and a returning learner can resume.
- The landing page has no stale topic labels or invented course metadata.
- Navigation works in live and mock modes with keyboard and mobile layouts.
- Tests cover destination links and representative empty states.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
