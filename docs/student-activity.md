# Student Activity

The Content Studio Activity page at /admin/activity supports individual feedback.
Analytics continues to show aggregate outcomes.

## Data and access

Only authenticated administrators can call the two reporting RPCs. Student
names and emails are read on the server. Existing student table policies remain
in place. There is no public export or email sending service.

The feed includes student quiz attempts and Python Submit requests. It excludes
faculty records, guest samples and Python Run checks. Case reading is not an
assessment and is not included in this feed.

Quiz totals come from the assigned question order, including short practice
sessions. Answered means a selection was saved. Unanswered questions remain in
the denominator after submission. In-progress work never displays a final score.
Elapsed time includes time away and is not an estimate of active study time.

## Workflow

Search by student name, email, topic, challenge or course. Filter by course,
activity, status and inclusive UTC calendar dates. Summary counts describe all
matching results. Pages contain 25 records ordered by start time.

View opens the selected attempt above the table. Quizzes show each question,
selected and correct answers, concepts, difficulty, confidence and explanation.
Python submissions show code, runner results and help events recorded before
submission. Events can span previous attempts and are labeled accordingly.

Draft email feedback opens the administrator's mail application with the
student address and a short result summary. The administrator writes their
feedback and sends it. No email is sent by this application.

## Deployment

Apply supabase/migrations/20261226000001_student_activity.sql to the same
Supabase project as the frontend, then deploy the frontend. The page displays an
explicit migration message if the RPC is absent. No database connection displays
a configuration empty state.

Run pnpm exec node supabase/tests/student-activity.mjs for migration and
permission coverage, plus pnpm typecheck, pnpm lint and pnpm build.
