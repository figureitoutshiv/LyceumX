You are working in the LyceumX repository, a React/TypeScript/Vite machine-learning learning platform with Supabase-backed and mock modes. Work on this step only, using the current checkout as the source of truth.

Before editing, read applicable AGENTS.md files, docs/learner-experience/STATUS.md and the relevant code. Check git status and preserve unrelated user changes. Verify what earlier steps actually implemented. If this step is partly done, finish and test the remaining work. If already complete, verify it and record the evidence. If a prerequisite is missing, identify it and complete only the minimum needed for this step or record the precise blocker.

Step 04 — Make guest practice useful

The live quiz setup in src/features/quiz/LiveQuiz.tsx labels Practice with Immediate feedback, but guests receive three questions without grading or explanations. The result screen asks them to sign in. The Supabase quiz RPCs currently protect answer keys and allow guest samples.

1. Inspect the current guest attempt API, answer handling, key protection, and session storage. Verify the behavior before changing it.
2. Give guests a small published sample with immediate correctness, a clear explanation, and a useful concept to revisit. Grade through a safe server endpoint or another existing protected mechanism. Never ship the full answer bank or hidden keys to the browser.
3. Keep the full assessment, persistent progress, and saved history available to signed-in learners. Explain that the guest sample is temporary and offer sign-in after the learning moment.
4. Handle refresh, repeated checks, unanswered questions, expired sessions, and service errors. Ensure guest actions cannot write to another learner's records or expose draft questions.
5. Update copy and tests for guest and signed-in flows, including RLS or RPC tests where relevant.

Acceptance criteria
- A guest can answer each of the three sample questions and see correctness and explanation.
- The UI accurately describes what is saved and what sign-in adds.
- Published sample feedback cannot reveal the rest of the question bank or private drafts.
- Signed-in attempts, scoring, and review still work.
- Local tests cover successful feedback, unauthorized requests, and failures.

Use local tests and disposable fixtures. Do not change hosted data, deploy, expose secrets, or create a commit. Run relevant checks, including pnpm lint and pnpm typecheck when practical. Update docs/learner-experience/STATUS.md with the step state, files changed, exact commands and results, manual checks, remaining work, and any required operator actions. Report the outcome and blockers in your final response.
