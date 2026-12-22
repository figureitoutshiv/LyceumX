# LyceumX learner experience improvement plan

This is a sequential implementation plan for the learner experience audit. The numbered prompts are ready to paste into an AI coding environment with access to this repository. Each prompt describes its own scope and asks the agent to inspect the current code and handoff record first.

## Goal

Make LyceumX feel like a coherent machine-learning course. Learners should understand a concept, practice it, receive useful feedback, apply it in Python and an engineering case, and know what to revisit. Keep the warm academic identity and existing faculty and security infrastructure.

## How to use the prompts

1. Open the repository in your coding tool. Start with [01](prompts/01-baseline.md).
2. Copy the entire next prompt file into the coding tool. Run one step at a time and review its changes and test results.
3. The agent updates [STATUS.md](STATUS.md) with completed work, verification, and blockers. Keep that file in the repository when switching tools or chats.
4. Continue with the next numbered prompt once its prerequisites are verified. If a step is partly done, rerun that prompt to finish the remaining work.
5. The final step checks the integrated experience and prepares a release checklist. Publishing to a hosted database or deploying requires separate authorization.

When switching coding tools, open the same checkout with the latest changes and handoff file. Paste the next prompt in full. If the new tool cannot access the repository, provide the relevant files and handoff record first. Review the recorded verification before continuing.

Each prompt asks the agent to inspect the actual repository. The live website and repository seed can differ. Hosted data changes must be reviewed and performed through the authorized release process.

## Sequence

| Step | Deliverable | Depends on |
| --- | --- | --- |
| [01](prompts/01-baseline.md) | Baseline inventory and repeatable checks | None |
| [02](prompts/02-content-integrity.md) | Coherent topic releases and safer publishing | 01 |
| [03](prompts/03-lessons.md) | In-product lessons and one complete example | 02 |
| [04](prompts/04-guest-feedback.md) | Useful guest practice feedback | 02 |
| [05](prompts/05-practice-sessions.md) | Short practice sessions and clearer feedback | 04 |
| [06](prompts/06-review.md) | Question-level review and meaningful scheduling | 05 |
| [07](prompts/07-progress.md) | Honest progress and contextual recommendations | 06 |
| [08](prompts/08-cases.md) | Substantive case studies and saved reflections | 02, 03 |
| [09](prompts/09-debugging.md) | Learner-centered debugging experience | 02, 03 |
| [10](prompts/10-voice-navigation.md) | Clear language, navigation, and next actions | 03–09 |
| [11](prompts/11-visual-accessibility.md) | Topic visuals, responsive layout, and accessibility | 10 |
| [12](prompts/12-release-check.md) | Integrated verification and release guide | 01–11 |

Steps 04, 08, and 09 can be undertaken after their prerequisites, but keep the status record current and avoid simultaneous edits to shared files.

## Architecture to preserve

- React, TypeScript, Vite, shared UI components, and CSS tokens live under `src/`.
- Supabase-backed functionality is selected when configured. A separate mock mode supports local demos. Review both paths when changing shared behavior.
- Published topic metadata and activities are versioned separately. RLS, server RPCs, and publication checks protect answers, drafts, and learner records.
- The Python runner and Edge Function handle code execution. Keep hidden tests and reference solutions protected.
- Existing tests include `pnpm lint`, `pnpm typecheck`, `pnpm test:progress`, and SQL tests under `supabase/tests/`. Inspect each test's setup before running it.

## Evidence from the audit

The public site showed a Linear Regression topic under a `naive-bayes` slug, probability prerequisites, a Linear Regression quiz, and a Naive Bayes case study. The homepage's “Open Naive Bayes” link led to that topic. The repository seed described Naive Bayes consistently. Verify current data before choosing the repair.

Guest practice showed questions without graded feedback. The live case study repeated its opening sentence and displayed a reflection question without a response field. Source review found alphabetical recommendations, broad quiz assignment, and completion rules that can count a submitted quiz or reviewed debugging solution as finished.

These observations establish a starting point. They do not establish how the content was authored. See the status file for the verification state.

## Done means

- One complete topic has consistent metadata, lesson, quiz, debugging task, and case study.
- A guest can learn from a short sample. A signed-in learner can resume, review a specific mistake, and see why the next activity is suggested.
- Progress distinguishes activity completion, independent solves, assisted solves, and solution review.
- Public and faculty flows work at desktop and mobile sizes, including loading, empty, error, and keyboard states.
- Automated checks pass, relevant manual checks are recorded, and deployment and data-repair steps are documented for an authorized operator.
