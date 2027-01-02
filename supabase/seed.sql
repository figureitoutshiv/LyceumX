-- Run as a trusted database owner after both migrations. No demo accounts or credentials.
begin;

insert into public.courses (id, slug, title, description, position, status)
values ('10000000-0000-4000-8000-000000000001', 'machine-learning', 'Machine Learning',
  'Probabilistic classification, supervised learning and practical model debugging.', 1, 'published')
on conflict do nothing;

insert into public.modules (id, course_id, slug, title, position, status)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
  'classification', 'Classification', 1, 'published')
on conflict do nothing;

insert into public.topics (id, module_id, slug, position, status)
values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'naive-bayes', 1, 'published'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'logistic-regression', 2, 'published')
on conflict do nothing;

insert into public.topic_versions
  (id, topic_id, version_no, title, summary, objectives, duration_seconds, prerequisites, default_language, status, lesson)
values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 1, 'Naive Bayes',
   'Apply Bayes’ theorem with conditional independence assumptions, handle unseen features with Laplace smoothing, and avoid numerical underflow using log-probabilities.',
   '["Derive posterior class probabilities","Explain conditional independence","Apply smoothing and work in log space"]', 1440,
   '["Conditional Probability","Bayes’ theorem"]', 'Python 3.11', 'published',
   $lesson${
     "problem": "An email filter must label each message spam or ham from its word counts. With many possible words and only a few labelled emails, some word never appears in one class during training. How do we estimate probabilities without a single unseen word forcing the whole score to zero?",
     "explanation": "Naive Bayes applies Bayes' theorem and assumes that words are conditionally independent given the class. The score for a class is the class prior multiplied by each word's class-conditional probability. Because raw products of many small probabilities underflow, we add logarithms instead. Laplace smoothing adds a pseudocount alpha to every word count so an unseen word gets a small, finite probability rather than zero.",
     "example": {
       "title": "Smoothed spam score for the word \"offer\"",
       "body": "Suppose 4 spam emails contain 20 tokens in total and \"offer\" appears 3 times; 6 ham emails contain 60 tokens and \"offer\" appears once. With a 10-word vocabulary and alpha = 1:\n\n- P(offer | spam) = (3 + 1) / (20 + 1 x 10) = 4/30 ≈ 0.133\n- P(offer | ham) = (1 + 1) / (60 + 1 x 10) = 2/70 ≈ 0.029\n\nUsing the priors P(spam) = 0.4 and P(ham) = 0.6, the log scores are log(0.4) + log(0.133) ≈ -2.93 for spam and log(0.6) + log(0.029) ≈ -4.07 for ham. Spam wins, and no term was zero.",
       "takeaway": "Compare sums of log-probabilities, and always smooth before taking the logarithm."
     },
     "quick_check": {
       "question": "With alpha = 1, a 10-word vocabulary and 20 spam tokens, what is the smoothed probability of a word seen 3 times in spam?",
       "options": ["4/30", "3/20", "3/30", "4/20"],
       "correct": 0,
       "explanation": "Laplace smoothing adds alpha to the count and alpha x vocabulary size to the denominator: (3 + 1) / (20 + 10) = 4/30."
     }
   }$lesson$::jsonb),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 1, 'Logistic Regression',
   'Model binary outcomes through the log-odds of a linear predictor.',
   '["Interpret log-odds","Use the sigmoid function","Explain the classification threshold"]', 1200,
   '["Linear algebra","Probability"]', 'Python 3.11', 'published', '{}'::jsonb)
on conflict do nothing;

update public.topics t set live_metadata_version_id = v.id
from public.topic_versions v
where v.topic_id = t.id and v.version_no = 1 and t.live_metadata_version_id is null
  and t.id in ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002');

insert into public.activity_versions (id, topic_id, type, version_no, state, published_at)
values
  ('50000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'quiz', 1, 'published', '2026-12-21T00:00:00Z'),
  ('50000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'debug', 1, 'published', '2026-12-21T00:00:00Z'),
  ('50000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000001', 'industry', 1, 'published', '2026-12-21T00:00:00Z'),
  ('50000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000002', 'quiz', 1, 'published', '2026-12-21T00:00:00Z'),
  ('50000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000002', 'debug', 1, 'draft', null),
  ('50000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000002', 'industry', 1, 'draft', null)
on conflict do nothing;

insert into public.mcq_questions (id, activity_version_id, external_id, question, options, concept_tag, difficulty, question_type, timestamp_seconds)
values
  ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001',
   'NB-Q001', 'Which assumption allows Naive Bayes to factor the joint feature likelihood?',
   '["All labels are equally likely","Features are conditionally independent given the class","Features follow a uniform distribution","Every token occurs in every class"]',
   'Conditional independence', 'Easy', 'single_choice', 240),
  ('60000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001',
   'NB-Q002', 'With Laplace smoothing, which expression is the probability of a token never observed in a class?',
   '["0","1 / vocabulary size","alpha / (class token count + alpha × vocabulary size)","alpha × class token count"]',
   'Laplace smoothing', 'Intermediate', 'single_choice', 840),
  ('60000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000004',
   'LR-Q001', 'Which function converts a linear log-odds score into a binary-class probability?',
   '["Sigmoid","ReLU","Absolute value","Identity"]', 'Sigmoid', 'Easy', 'single_choice', 180)
on conflict do nothing;

-- Option indices are zero based; arrays support multiple-select questions.
insert into public.mcq_keys (question_id, correct_option, explanation, misconception)
values
  ('60000000-0000-4000-8000-000000000001', '1', 'Conditioning on the class lets the model approximate the joint likelihood as a product of individual feature likelihoods.', 'Conditional independence is weaker than unconditional independence.'),
  ('60000000-0000-4000-8000-000000000002', '2', 'Add alpha to the zero observed count and alpha times vocabulary size to the denominator so the distribution remains normalized.', 'A zero count must not force the entire posterior to zero when alpha is positive.'),
  ('60000000-0000-4000-8000-000000000003', '0', 'The sigmoid maps any real-valued log-odds score to a probability between zero and one.', 'The linear score itself is not a probability.')
on conflict do nothing;

insert into public.code_challenges
  (id, activity_version_id, external_id, title, description, starter_code, language,
   dependency_profile, entrypoint, difficulty, bug_type, concept_tag, hints_meta)
values (
  '70000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002',
  'NB-D001', 'Fix unseen-token log-likelihood', 'Return the smoothed log-likelihood for one token. The current implementation crashes when its count is zero.',
  $python$import math

def token_log_likelihood(count, total_tokens, vocab_size, alpha=1.0):
    probability = count / total_tokens
    return math.log(probability)
$python$,
  'python', 'python-stdlib-v1', 'token_log_likelihood', 'Intermediate', 'zero_frequency',
  'Laplace smoothing', '[{"index":1,"label":"Hint 1"},{"index":2,"label":"Hint 2"}]'
) on conflict do nothing;

insert into public.code_references (challenge_id, correct_code, explanation, hints)
values (
  '70000000-0000-4000-8000-000000000001',
  $python$import math

def token_log_likelihood(count, total_tokens, vocab_size, alpha=1.0):
    return math.log((count + alpha) / (total_tokens + alpha * vocab_size))
$python$,
  'Adding a positive pseudocount makes unseen tokens finite in log space and normalizes across the vocabulary.',
  '["Add alpha to the numerator before taking a logarithm.","Account for every vocabulary item in the denominator."]'
) on conflict do nothing;

insert into public.code_test_cases (id, challenge_id, external_id, args, expected, visibility, atol)
values
  ('80000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001',
   'NB-D001-V01', '[0,10,5,1]', to_jsonb(ln(1.0 / 15.0)), 'visible', 0.00000001),
  ('80000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000001',
   'NB-D001-V02', '[3,10,5,1]', to_jsonb(ln(4.0 / 15.0)), 'visible', 0.00000001),
  ('80000000-0000-4000-8000-000000000003', '70000000-0000-4000-8000-000000000001',
   'NB-D001-H01', '[0,0,20,0.5]', to_jsonb(ln(0.5 / 10.0)), 'hidden', 0.00000001),
  ('80000000-0000-4000-8000-000000000004', '70000000-0000-4000-8000-000000000001',
   'NB-D001-H02', '[100,1000,100,2]', to_jsonb(ln(102.0 / 1200.0)), 'hidden', 0.00000001)
on conflict do nothing;

insert into public.case_studies
  (id, activity_version_id, title, sector, evidence_type, structured_body, alt_text, reviewed_at)
values (
  '90000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003',
  'High-Throughput Email Triage with Multinomial Naive Bayes', 'Email security', 'illustrative',
  '{
    "read_minutes": 6,
    "summary": "An illustrative email-filtering pipeline scores messages using smoothed class-conditional word counts.",
    "problem": "A mail service needs to triage a high volume of messages while keeping classification costs low.",
    "architecture": "Tokenize message text, estimate per-class token frequencies, calculate log-likelihood scores, and route high-risk messages for review.",
    "implementation": "Use Laplace smoothing for unseen terms and sum log-likelihoods to prevent underflow. Compare posterior scores against a threshold selected using validation data.",
    "alternatives": "Logistic regression can learn discriminative weights; transformer models can capture context but require more compute.",
    "limitations": "Conditional independence is imperfect for language. Vocabulary and spam patterns change over time.",
    "reflection": "How would moving the spam threshold affect false positives and false negatives?"
  }',
  'Email triage workflow from tokenization through scoring and review.', '2026-12-21T00:00:00Z'
) on conflict do nothing;

insert into public.case_sources (id, case_study_id, title, url, published_at, accessed_at, position)
values
  ('a0000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001',
   'Paul Graham — A Plan for Spam', 'https://paulgraham.com/spam.html',
   '2002-08-01T00:00:00Z', '2026-12-21T00:00:00Z', 1)
on conflict do nothing;

-- Learning Progress Tracking spec example module & topic (idempotent).
insert into public.modules (id, course_id, slug, title, position, status)
values
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
   'supervised-learning', 'Supervised Learning', 2, 'published')
on conflict do nothing;

insert into public.topics (id, module_id, slug, position, status)
values
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', 'linear-regression', 1, 'published')
on conflict do nothing;

insert into public.topic_versions
  (id, topic_id, version_no, title, summary, objectives, duration_seconds, prerequisites, default_language, status, lesson)
values
  ('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000003', 1, 'Linear Regression',
   'Fit linear models using least squares and gradient descent, diagnose residuals, and evaluate regression error.',
   '["Formulate the linear regression hypothesis","Minimize mean squared error","Interpret coefficients and residuals"]',
   1500, '["Linear algebra","Basic calculus"]', 'Python 3.11', 'published', '{}'::jsonb)
on conflict do nothing;

update public.topics t set live_metadata_version_id = v.id
from public.topic_versions v
where v.topic_id = t.id and v.version_no = 1 and t.live_metadata_version_id is null
  and t.id = '30000000-0000-4000-8000-000000000003';

insert into public.activity_versions (id, topic_id, type, version_no, state, published_at)
values
  ('50000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000003', 'quiz', 1, 'published', '2026-12-21T00:00:00Z')
on conflict do nothing;

insert into public.mcq_questions (id, activity_version_id, external_id, question, options, concept_tag, difficulty, question_type, timestamp_seconds)
values
  ('60000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000007',
   'LIN-Q001', 'Which loss function does ordinary least squares linear regression minimize?',
   '["Mean squared error","Cross-entropy","Hinge loss","Absolute log-odds"]',
   'Least squares', 'Easy', 'single_choice', 120)
on conflict do nothing;

insert into public.mcq_keys (question_id, correct_option, explanation, misconception)
values
  ('60000000-0000-4000-8000-000000000004', '0', 'Ordinary least squares chooses parameters that minimize the sum (or mean) of squared residuals.', 'Cross-entropy is used for classification, not standard OLS regression.')
on conflict do nothing;

-- Seed default mastery criteria (4 activities x 3 levels) for all seeded topics.
-- Debugging values remain null ([OPEN]) until confirmed by the owner.
insert into public.topic_activity_criteria (topic_id, activity_type, level, min_required, total_available)
select t.id, c.activity_type::public.mastery_activity_type, c.level::public.mastery_level, c.min_required, c.total_available
from (
  values
    ('30000000-0000-4000-8000-000000000001'::uuid),
    ('30000000-0000-4000-8000-000000000002'::uuid),
    ('30000000-0000-4000-8000-000000000003'::uuid)
) as t(id)
cross join (
  values
    ('quiz',      '0', 20,   40),
    ('quiz',      '1', 20,   35),
    ('quiz',      'X', 10,   25),
    ('debug',     '0', null::integer, null::integer),
    ('debug',     '1', null::integer, null::integer),
    ('debug',     'X', null::integer, null::integer),
    ('industry',  '0', 3,    5),
    ('industry',  '1', 1,    3),
    ('industry',  'X', 1,    1),
    ('interview', '0', 12,   18),
    ('interview', '1', 10,   15),
    ('interview', 'X', 5,    10)
) as c(activity_type, level, min_required, total_available)
on conflict (topic_id, activity_type, level) do nothing;

commit;
