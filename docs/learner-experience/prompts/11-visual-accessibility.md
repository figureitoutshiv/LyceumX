You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 11 — Make visuals teach and polish responsive access

The existing warm palette, serif titles, dark theme, and shared tokens provide a useful identity. The landing page uses a decorative Gaussian wireframe from src/features/catalog/Distribution.tsx. Repeated cards and large mobile controls compete with the learning content.

1. Inspect src/styles/tokens.css, src/styles/app.css, the shared components, and the topic and lesson pages. Preserve the warm academic identity.
2. Add a topic-specific, mathematically correct visual to the example lesson. For Linear Regression, show data points, a fitted line, predictions, and residuals. For Naive Bayes, show word counts and class probabilities. Explain the visual in nearby text and provide a useful nonvisual equivalent.
3. Use an appropriate mix of article sections, compact lists, focused workspaces, and cards. Make the next action easy to find. Keep optional metadata visually secondary.
4. Check narrow and wide layouts, including lesson controls, quiz choices, code editing, navigation, and case tables. Keep tap targets usable and avoid horizontal page overflow.
5. Check keyboard order, visible focus, labels, contrast in both themes, status announcements, reduced motion, and zoom. Provide an accessible alternative to interactive graphics and avoid relying on color alone.
6. Add repeatable checks where the project supports them and record manual results with viewport sizes.

Acceptance criteria
- The example visual teaches the concept accurately and works with keyboard or a text alternative.
- Desktop and mobile layouts retain clear hierarchy and usable controls.
- Both themes have readable text and visible focus.
- The existing navigation and learning flows remain functional.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
