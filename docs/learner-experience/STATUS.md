# Learner experience handoff

This file is the shared record between coding sessions. Update it after each step using evidence from the current checkout. Preserve existing entries and record partial work explicitly.

## Starting point

- Audit reviewed public live screens and the React, CSS, and SQL source. Signed-in and faculty flows were reviewed in source only.
- The audit observed Linear Regression content attached to a `naive-bayes` topic with a Naive Bayes case study. The checked-in seed described Naive Bayes. Hosted data needs separate verification.
- At plan creation, `pnpm lint` and `pnpm exec tsc --noEmit --incremental false` passed in the audit session. Recheck in the current checkout.
- The plan adds documentation only. No implementation or hosted data repair has been performed by this planning step.

## Step tracker

| Step | State | Evidence or next action |
| --- | --- | --- |
| 01 Baseline | Verified complete | Local inventory and checks recorded below; hosted-data verification is an operator action |
| 02 Content integrity | Verified complete | Alignment review, acknowledgement enforcement and tests recorded below; hosted topic repair is an operator action |
| 03 Lessons | Verified complete | Versioned lesson on topic metadata, faculty authoring, preview and tests recorded below |
| 04 Guest feedback | Verified complete | Read-only guest grading RPC, UI feedback and tests recorded below; deployment is an operator action |
| 05 Practice sessions | Verified complete | Short sessions with saved sets, confidence semantics and tests recorded below; deployment is an operator action |
| 06 Review | Verified complete | Focused review screen, retry scheduling and tests recorded below; deployment is an operator action |
| 07 Progress | Verified complete | Evidence metrics, rule-based recommendation and tests recorded below; deployment is an operator action |
| 08 Cases | Pending | Inspect live article and reflection support |
| 09 Debugging | Pending | Inspect lab controls, results, and assistance |
| 10 Voice and navigation | Pending | Inspect shared shells and learner pages |
| 11 Visuals and accessibility | Pending | Check responsive and keyboard behavior |
| 12 Release check | Pending | Run integrated verification |

## Session handoff entries

### Step 07 Progress and recommendations — 2026-12-22

- **State** — Verified complete locally.
- **Checkout** — `main` at `574718f`. Uncommitted: `docs/`, migration `20261222000006_progress_evidence.sql`, `supabase/tests/progress-evidence.mjs`, `LiveProgress`, `Progress` (mock), `progressAdapter`, `package.json`.
- **Implemented** — The dashboard now returns `next_action` with a reason and a real destination, ordered: resume unfinished work, due reviews, repeated concept misses (2+ on one concept), next unstarted topic, then any published topic. Progress returns a `quiz` block (attempts, correct answers, questions answered) and `solutions_reviewed` alongside independent, assisted and case-read counts. The progress page separates Activity completion from Evidence of understanding, labels solutions reviewed as not a solve, flags concepts with fewer than five answers as too little evidence, and gives empty states a link to practice.
- **Decisions** - Completion stays what the database already records (submitted quiz, read case, finished lab); understanding is shown as counts with sample sizes, not mastery percentages. Recommendations are deterministic SQL rules, so the reason always matches the learner's own history. Historical attempts and review stages were not rewritten.
- **Verification** — `npm run lint`, `npm run typecheck` and all eight SQL suites passed. `test:evidence` covers a new learner, unfinished attempt priority, due reviews, repeated concept errors after clearing reviews, low-score quiz counts, assisted vs independent solves, solution reviews, changed releases, empty data and cross-user isolation.
- **Remaining** - The updated dashboard and progress pages were not exercised in a browser against hosted data. Date-range filtering still applies to history and evidence but not to topic completion counts, which are current-state.
- **Operator actions** - Apply the migration at the next authorized release.
- **Next step** - `prompts/08-cases.md`.

### Step 06 Review loop — 2026-12-22

- **State** — Verified complete locally.
- **Checkout** — `main` at `574718f`. Uncommitted: `docs/`, migration `20261222000005_review_loop.sql`, `supabase/tests/review-loop.mjs`, `LiveProgress`, `progressAdapter`, `Router`, `database.types.ts`, `package.json`.
- **Implemented** — New `get_review_item_detail(item)` (owned items only) returns the exact question or debugging challenge, the learner's previous response or last submission, the topic, and whether the source release is still published, without keys or reference solutions. New `submit_review_retry(item, selection)` grades a one-question practice attempt on the same source version, returns correctness, explanation and misconception, and advances the schedule once from the reviewed stage. The queue now links to `/review/:itemId`; the focused page offers retry, clearly labelled self-marking, snooze and dismiss, and a fallback link to the current topic when a release was replaced.
- **Decisions** — Review identity and source version are reused. A retry is a real attempt so grading and history stay server-controlled. Self-marking is labelled as schedule-only, not a correct answer. The detail endpoint returns no answer key so the explanation appears only after the retry.
- **Verification** — `npm run lint`, `npm run typecheck` and all seven SQL suites passed (`test:progress`, `baseline`, `integrity`, `lessons`, `guest`, `sessions`, `review`). `test:review` covers focused detail, previous response, no key leakage, cross-user denial, wrong and correct retries, stage progression on repeats, idempotent marking, snooze/dismiss, debug items, and replaced releases.
- **Remaining** — The focused review page was not exercised in a browser (needs a signed-in learner; hosted RPCs are not deployed). The debugging deep link `?challenge=` relies on the existing debug lab parameter.
- **Operator actions** — Apply the migration at the next authorized release.
- **Next step** — `prompts/07-progress.md`.

### Step 05 Practice sessions — 2026-12-22

- **State** — Verified complete locally.
- **Checkout** — `main` at `574718f`. Uncommitted: `docs/`, migration `20261222000004_practice_sessions.sql`, `supabase/tests/practice-sessions.mjs`, `LiveQuiz`, `Quiz`, `quizAdapter`, `database.types.ts`, `package.json`.
- **Implemented** — `start_practice_session(topic, length, attempt?)` creates a normal practice attempt whose `question_order` holds a stable, concept-balanced set (one item per concept per round, easiest first, capped by the bank). Resume returns the saved set. The setup page offers Quick (5), Topic (10) and Full assessment with lengths and feedback timing stated up front; mode and timed options appear only for the full assessment. Incorrect answers now offer a next action (lesson or review queue). Review creation treats omitted confidence as unknown: only an explicit low choice creates `low_confidence`. Mock setup gained the same session choices.
- **Decisions** — Short sessions reuse `quiz_attempts`/`question_order` instead of a new table, so existing attempts, scoring and results are untouched. One active attempt per topic is resumed rather than replaced. The full assessment keeps the legacy `start_quiz_attempt` path. The confidence fix is behavioral, not data repair: historical answers keep their stored values.
- **Verification** — `npm run lint`, `npm run typecheck`, `test:progress`, `test:baseline`, `test:integrity`, `test:lessons`, `test:guest`, `test:sessions` all passed. `test:sessions` covers capped small banks, concept coverage, stable resume by attempt id, no key leakage, null versus explicit low confidence, scoring, legacy attempts, and guest authorization. Browser check: the live guest setup renders the three session cards with quick enabled and correct counts.
- **Remaining** — The runner's new next-action links were not exercised in a browser (the live grading RPCs are not deployed; mock mode uses its own quiz runner). Mobile layout not manually checked.
- **Operator actions** — Apply the migration at the next authorized release.
- **Next step** — `prompts/06-review.md`.

### Step 04 Guest feedback — 2026-12-22

- **State** — Verified complete locally.
- **Checkout** — `main` at `574718f`. Uncommitted: `docs/`, migration `20261222000003_guest_sample_feedback.sql`, `supabase/tests/guest-feedback.mjs`, `LiveQuiz` and `quizAdapter` changes, `package.json`.
- **Implemented** — New read-only `grade_guest_sample(topic, question, selection)` RPC for guests: it only grades one of the first three questions (by external ID) of the published quiz of a published topic, validates the selection, and returns correctness, the correct option, the explanation, the misconception and the concept tag. The guest runner now offers Check answer, clears stale feedback when the answer changes, and keeps answers in session storage. Copy states the sample is temporary, and the results screen reviews each answer with a sign-in offer.
- **Decisions** — Grading stays stateless and writes nothing, so guests cannot touch learner records. The endpoint returns the key only for the sample questions a guest can already see; the rest of the bank, drafts and `mcq_keys` stay protected. Signed-in learners keep their persisted practice/test flow. Mock mode already grades guests in-browser with its own component and was left unchanged.
- **Verification** — `npm run lint`, `npm run typecheck`, `test:progress`, `test:baseline`, `test:integrity`, `test:lessons`, `test:guest` all passed. `test:guest` covers correct and wrong feedback, repeated checks, other-topic and draft questions, malformed selections, no writes, and signed-in scoring/review.
- **Remaining** — The new guest check UI could not be exercised against hosted Supabase because the RPC is not deployed there yet. Mobile layout not manually checked.
- **Operator actions** — Apply the migration at the next authorized release; until then the live guest sample will show a service error when checking an answer.
- **Next step** — `prompts/05-practice-sessions.md`.

### Step 03 Lessons — 2026-12-22

- **State** — Verified complete locally.
- **Checkout** — `main` at `574718f`. Uncommitted: `docs/`, migration `20261222000002_topic_lessons.sql`, seed lesson, `supabase/tests/lessons.mjs`, lesson UI and adapters, `package.json`.
- **Implemented** — `lesson` jsonb on `topic_versions` (versioned with metadata, so existing RLS already limits guests to the live release). `private.valid_lesson` validates shapes; `admin_save_lesson` saves into the topic draft (creating one from live metadata when needed). `LessonPanel` (`src/features/catalog/Lesson.tsx`) renders problem, explanation, worked example and an interactive quick check, with an honest fallback when empty. Topic workspace shows it for guests; publish page previews it; the catalog manager authors it. Naive Bayes email-classification lesson added to the seed and mock fixtures.
- **Decisions** — Lessons live on `topic_versions` instead of a new table so publication, history and RLS are reused unchanged. The quick check is an ungraded self-check, so its answer ships with the published lesson and is not a protected assessment key; it never affects progress or scores. Correct option is stored as a zero-based index; the renderer hides the check if the key is invalid. Faculty lesson edits are saved by a separate button so they never silently ride on the metadata form.
- **Verification** — `npm run lint`, `npm run typecheck`, `test:progress`, `test:baseline`, `test:integrity`, `test:lessons` all passed. Browser checks: live topic shows the guest fallback; mock mode shows the full lesson and the quick check returns "Correct." with its explanation.
- **Remaining** — Faculty publish-page preview and the lesson editor were not exercised against hosted Supabase (no faculty session here). Mobile layout was not manually checked.
- **Operator actions** — Apply the new migration at the next authorized release. Hosted lesson content is still absent until an operator publishes it; the hosted `naive-bayes` topic mismatch from step 02 also remains.
- **Next step** — `prompts/04-guest-feedback.md`.

### Step 02 Content integrity — 2026-12-22

- **State** — Verified complete locally. Hosted topic repair remains an operator action.
- **Checkout** — `main` at `574718f`. Uncommitted: `docs/`, new migration and tests, `src/features/catalog/Catalog.tsx`, `src/features/admin/LivePublish.tsx`, `src/services/api/industryAdapter.ts`, `src/lib/supabase/database.types.ts`, `package.json`.
- **Implemented** — Homepage button now reads `Open {topic.title}` from the loaded topic instead of a hardcoded "Open Naive Bayes". New migration `supabase/migrations/20261222000001_release_alignment.sql`: `release_acknowledgements` table (admin-only RLS), `admin_release_alignment` (combined metadata, objectives, quiz concepts, debugging concepts, case title, retained activities, warnings, acknowledgement state), `admin_acknowledge_release`, and an atomic publish that refuses a subject change without an acknowledgement and records the acknowledgement ID on the publish event. Publish page shows the combined review with a required review note. New `supabase/tests/content-integrity.mjs` (`npm run test:integrity`).
- **Decisions** — Slugs stay immutable public identifiers; the label now follows the title so links and labels cannot diverge. Subject consistency is a human review, not title matching: the server only detects metadata changes with retained live activities and requires an explicit note. Quick publish entry points also pass through the acknowledgement check because the private atomic function enforces it. Mock mode stays a client-only demo without server acknowledgement.
- **Verification** — `npm run lint` and `npm run typecheck` passed. `npm run test:progress`, `npm run test:baseline`, `npm run test:integrity` passed. Live check at http://localhost:5173/: hosted `naive-bayes` topic currently renders "Linear Regression", and the homepage button now reads "Open Linear Regression", matching its destination.
- **Remaining** — Repair the hosted topic (slug/metadata/activity alignment) through the release workflow. Verify guest feedback and completion semantics in later steps.
- **Operator actions** — Hosted `naive-bayes` topic still shows Linear Regression metadata/content. An authorized operator must correct it with the versioned publish flow; nothing hosted was changed here. Apply the new migration during the next authorized release.
- **Next step** — `prompts/03-lessons.md`.

### Step 01 Baseline — 2026-12-22

- **State** — Verified complete for source and local checks. Hosted-data verification is not possible from this checkout.
- **Checkout** — `main` at `574718f` ("First Commit"). Uncommitted: `docs/` (untracked plan), `supabase/tests/baseline-regressions.mjs`, `package.json` script, `.vite-dev.log` (dev server log, disposable).
- **Implemented** — Baseline inventory recorded below. Added `supabase/tests/baseline-regressions.mjs` (`npm run test:baseline`): migrates and seeds PGlite, then asserts content alignment, ungraded guest sample, zero-score completion semantics, and incorrect-answer review routing.
- **Decisions** — The checked-in seed is internally consistent (naive-bayes topic, Naive Bayes metadata, questions and case study). The audit's Linear Regression mismatch is therefore a hosted-data observation that cannot be reproduced locally. SQL fixture tests were not run because they need an isolated seeded Postgres/Supabase instance. pnpm is not installed in this environment; npm scripts were used instead.
- **Verification** — `npm run lint` passed. `npm run typecheck` passed. `npm run test:progress` passed ("Step 9 migrations and ownership checks passed."). `npm run test:baseline` passed ("Step 01 baseline regressions passed."). Dev server starts and serves the app at http://localhost:5173/ (HTTP 200).
- **Remaining** — Run `supabase/tests/*.sql` fixture tests against a disposable Supabase instance. Verify hosted topic metadata/activity alignment, guest feedback, and completion rules against the live site (steps 02, 04, 05, 07). Confirm the alphabetical recommendation claim (step 07).
- **Operator actions** — Hosted data may still attach Linear Regression content to the `naive-bayes` topic. Requires authorized release-process review; nothing was changed here.
- **Next step** — `prompts/02-content-integrity.md` after hosted data is verified, or continue locally with source-level fixes.

## Baseline inventory (step 01)

- **Routes (src/app/Router.tsx)** — Public: `/`, catch-all 404. Student: `/library`, `/courses/:courseId`, `/topics/:topicId`, `/dashboard`, `/review`, `/progress`, `/settings`. Focus: `/topics/:topicId/{quiz,quiz/run/:attemptId,quiz/results/:attemptId,debug,debug/summary,case}` and `/learn/:courseSlug/:topicSlug/{quiz,quiz/:attemptId,quiz/:attemptId/result,debug,debug/result,industry}`. Auth: `/auth`, `/auth/sign-in`, `/auth/recovery`, `/auth/reset`. Admin: `/admin`, `/admin/topics`, `/admin/topics/:topicId/{mcqs,edit,industry,preview,publish,debug,details}`, `/admin/structure`, `/admin/analytics`.
- **Data sources** — Supabase-backed mode when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set (`src/lib/supabase/client.ts`; adapters in `src/services/api`, live screens in `src/features/**/Live*.tsx`). Mock mode otherwise (`src/mocks/fixtures.ts`, `src/app/MockStateContext.tsx`). Server: `supabase/migrations`, `supabase/seed.sql`, `supabase/functions/debug-runner`, `runner/`.
- **Current checkout mode** — `.env.local` sets both Supabase variables, so the dev server runs in live mode. No values were printed.
- **Safe local runs** — Mock mode: unset both `VITE_` Supabase variables (or move `.env.local` aside), then `npm run dev`. Disposable Supabase: `supabase start` and `supabase db reset` apply migrations and seed locally, then point the two `VITE_` variables at the local API URL and anon key from `supabase status` (never commit or print them).
- **Existing tests** — `npm run lint` (eslint), `npm run typecheck` (tsc -b), `npm run test:progress` (PGlite SQL behavior), `npm run test:baseline` (new), and `supabase/tests/*.sql` fixtures (`rls`, `mcq_vertical_slice`, `debug_vertical_slice`, `industry_and_publish`) that require an isolated seeded database.
- **Observed source findings** — Submitting a quiz marks the activity completed regardless of score (`20261221000003_mcq_vertical_slice.sql`). Debug progress counts a challenge as finished when the solution was revealed (`debug_category` returns `solution_reviewed`). Reading a case marks it completed. The live guest sample has no attempt id and no answer key, so it is ungraded; mock-mode guests are graded client-side. The landing page hardcodes an "Open Naive Bayes" link (`src/features/catalog/Catalog.tsx`).
- **Assumptions / untested** — Signed-in and faculty flows were not exercised against hosted Supabase here. Recommendation ordering and broad quiz assignment were not re-verified.

For each session, record the step, state, files changed, behavior implemented, exact commands and results, manual checks, remaining work, and any deployment or data actions still needed. Never record credentials or learner data.

## Handoff entry template

Copy this section for each session and place the new entry above older entries.

### Step and date

- **State** — Pending, in progress, blocked, or verified complete
- **Checkout** — Branch and commit identifier, plus relevant uncommitted changes
- **Implemented** — Behaviors and files changed
- **Decisions** — Important design, data, and compatibility choices
- **Verification** — Exact commands, results, and manual checks
- **Remaining** — Specific unfinished tasks and blockers
- **Operator actions** — Hosted migrations, content publishing, or deployment steps still pending
- **Next step** — The next prompt file and any prerequisite checks
