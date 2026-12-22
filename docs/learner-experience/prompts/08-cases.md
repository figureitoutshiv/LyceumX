You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 08 — Make engineering cases substantive and interactive

The audited live Naive Bayes email triage case repeated its opening sentence across the summary and problem sections. It showed a reflection question without a response field. The live reader uses src/features/industry/Industry.tsx and CaseArticle.tsx. Mock mode already supports reflection notes.

1. Inspect case content, versioning, faculty editing, publication checks, and read-state handling. Verify topic alignment from step 02.
2. Improve the example case with a concrete problem, data or clearly labeled illustrative numbers, a decision, tradeoffs, limitations, and credible sources where applicable. Keep documented claims sourced and label hypothetical scenarios as illustrative.
3. Remove duplicate text. Show a reading estimate appropriate to the content or use a clearly explained editorial estimate. Support a useful diagram or small table when it adds clarity.
4. Add an optional private reflection response for signed-in learners, with save, edit, and error states. Enforce ownership in the backend. Guests can read and consider the prompt without creating an account.
5. Extend faculty preview and editing as needed. Preserve safe Markdown handling, existing sources and read state. Test publication visibility, reflection privacy, and version changes.

Acceptance criteria
- The example case matches its topic and explains a real decision with consequences.
- The reflection can be saved privately and reopened by its owner.
- Guests can read the full published case.
- Tests cover permissions, editing, and existing article behavior.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
