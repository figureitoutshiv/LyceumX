# LyceumX Supabase setup

The frontend uses the browser-persisted demo when either public environment value is absent. With both values set, authentication, catalog management, learning activities, progress, review and faculty analytics use Supabase. Debug execution uses an isolated external Python runner and reports U13 if the runner is unavailable.

## 1. Configure the public client

Create `.env.local` in the project root using the values from the Supabase project's **Connect** or **Settings → API Keys** panel.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_ANON_OR_PUBLISHABLE_KEY
```

Use the legacy public anon key or the publishable key. Keep the service role/secret key exclusively in a trusted server environment. `.env.local` is ignored by Git, and the Vite configuration rejects privileged Supabase keys in browser environment values. Restart the frontend after editing the environment.

In the Supabase dashboard under **Authentication → URL Configuration**, set the site URL to the application's actual origin. Add the exact `/auth/sign-in` and `/auth/reset` redirect URLs for that origin (for example, `http://localhost:5173/auth/reset`). Recovery and confirmation use PKCE, so open emailed links in the same browser that requested them. Consult the [Supabase redirect URL guide](https://supabase.com/docs/guides/auth/redirect-urls).

## 2. Apply the migrations and seed

The hosted LyceumX project is linked and the first five migrations and seed have been applied. Use the [project's Table Editor](https://supabase.com/dashboard/project/qkqsvyidhvjyhlohwllh/editor) to inspect the data. For future deployments, use the Supabase CLI from the repository so migration history stays synchronized:

```powershell
pnpm exec supabase migration list --remote
pnpm exec supabase db push --dry-run --remote
pnpm exec supabase db push --remote
pnpm exec supabase config diff
pnpm exec supabase config push
```

The database deployment applies these files in order:

1. `supabase/migrations/20261221000001_initial_schema.sql`
2. `supabase/migrations/20261221000002_rls_policies.sql`
3. `supabase/migrations/20261221000003_mcq_vertical_slice.sql`
4. `supabase/migrations/20261221000004_debug_vertical_slice.sql`
5. `supabase/migrations/20261221000005_industry_and_publish.sql`
6. `supabase/migrations/20261221000006_progress_review_analytics.sql`
7. `supabase/migrations/20261221000007_faculty_catalog_management.sql`

The initial sample data is loaded by `supabase/seed.sql`.

Alternatively, the included `supabase/config.toml` supports the Supabase CLI local database workflow. The seed provisions Machine Learning → Classification, including Naive Bayes (all three activities) and Logistic Regression (quiz only). It creates no Auth accounts and is safe to rerun against the seeded data.

The schema includes 22 RLS-enabled tables. Server RPCs validate quiz ownership, assigned questions, answer changes, and attempt status. Grading and reference data are server managed. Public activity counts expose only counts for published releases. Guest quiz samples return up to three questions with no answer keys. A signed-in student's practice explanation becomes available after checking and committing an answer. Test results become available after submission. Import and publish RPCs authorize faculty through the server-managed profile role.

## 3. Set your faculty role

After applying migration 7, open **Faculty Workspace → Courses & modules** to create, edit, publish, archive or restore catalog entries. Delete is available for unused drafts. Topics with learner or publication history must be archived. Edit topic metadata through **Topics → Edit topic details**, then use **Preview & publish** to release it. Course and module publication follows the parent hierarchy.

Register using the app, complete email confirmation if enabled, and locate your user under **Authentication → Users**. Copy your own user UUID. In the SQL editor, as the database owner, execute:

```sql
update public.profiles
set role = 'admin'
where id = 'YOUR_AUTH_USER_UUID'::uuid;
```

Confirm the affected profile is yours before running the statement. Sign out and back in to refresh the profile. New sign-ups always have the student role, and the browser cannot assign faculty roles.

In Content Studio, select **Topics → Edit MCQs**, **Edit Debug**, or **Edit Industry**. The quiz and debugging editors accept validated UTF-8 CSV imports; the industry editor saves structured Markdown and ordered, dated sources. Select **Preview & publish** to inspect readiness, switch between the guest and student previews, and release selected ready activities with the topic metadata in one transaction. Unselected live activities and historical attempts retain their versions. The quick MCQ and debugging publish buttons also use the atomic release validator. Student activity pages are available from the topic workspace, including `/learn/machine-learning/naive-bayes/quiz`, `/learn/machine-learning/naive-bayes/debug`, and `/learn/machine-learning/naive-bayes/industry`.

## 4. Python runner integration

The `debug-runner` Edge Function accepts only authenticated learner calls. It claims submissions through service-only RPCs, dispatches a job to the external runner and records a sanitized result. Every Python test executes in a separate locked-down container. See [runner/README.md](runner/README.md) for local setup, the HTTP contract and the hosted runner's `RUNNER_API_URL` and `RUNNER_SHARED_SECRET` configuration. These values belong exclusively in Edge Function secrets, outside the Vite browser environment. A runner with no available execution backend reports `runner_unavailable` (U13); the editor and drafting remain available.

## Verification

The included `supabase/tests/rls.sql` checks the seeded catalog, all table RLS flags, student ownership, server-managed roles and grading fields, draft access, and restrictions on answer keys, reference code, and hidden tests. `supabase/tests/mcq_vertical_slice.sql` exercises guest access, owner-authenticated quiz actions, atomic import validation, publication, review items, and idempotent grading. `supabase/tests/debug_vertical_slice.sql` verifies draft import and publication, hint/reveal authorization, runner payload isolation, submission outcomes, idempotence, progress and archived history. `supabase/tests/industry_and_publish.sql` exercises public article visibility, dated source validation, explicit read toggles, failed-release rollback, partial publication, metadata promotion and publish request idempotency. Run these as the database owner on a disposable seeded database; fixtures roll back on completion. The Python runner contract tests are in `runner/test_runner.py`.
