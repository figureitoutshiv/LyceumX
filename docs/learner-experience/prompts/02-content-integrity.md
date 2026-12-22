You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 02 — Align topics and strengthen publishing

The audit observed Linear Regression metadata and quiz content attached to a naive-bayes slug and a Naive Bayes case study. The checked-in supabase/seed.sql describes Naive Bayes. Catalog mapping in src/services/api/catalogAdapter.ts loads metadata and activities separately. The faculty editor keeps existing slugs read-only. Publishing checks required fields and activity readiness but does not evaluate subject alignment.

1. Inspect the current seed, catalog mapping, faculty editor, publish preview, and SQL publication functions. Verify whether the mismatch still exists in the available environment.
2. Make the homepage link label derive from the actual topic title. Handle stale or misleading slugs through a documented, backward-compatible approach if a repair is needed.
3. Add a faculty preview that shows metadata, objectives, quiz concepts, debugging concepts, and the case together. Provide an explicit human review path when a topic subject changes or activities are retained across a metadata change. Do not rely on title matching as proof of semantic consistency.
4. Repair the checked-in example content if needed. Provide a safe, reviewed procedure for correcting existing hosted releases through the versioned publishing workflow. Preserve historical attempts and links.
5. Add tests for mismatched or changed metadata, preview warnings, valid releases, and authorization. Use new migrations for database changes and preserve RLS and answer-key secrecy.

Acceptance criteria
- The example topic and all published activities describe the same subject.
- Faculty can see what will be released and acknowledge meaningful subject changes.
- Existing links and historical attempts remain usable.
- The homepage label matches its destination.
- Document any hosted correction as pending unless an authorized operator has performed it.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
