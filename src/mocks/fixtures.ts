import type {
  CaseStudy,
  Answer,
  Challenge,
  Course,
  Draft,
  MockState,
  ReviewItem,
  Question,
  Topic,
} from "../types";

export const demoUsers = {
  student: {
    name: "Elena Vance",
    email: "elena@example.com",
    role: "student" as const,
  },
  admin: {
    name: "Dr. Maya Lin",
    email: "maya@example.com",
    role: "admin" as const,
  },
};

const moduleOf = (id: string, title: string) => ({
  id,
  title,
  description: "",
});
export const courses: Course[] = [
  {
    id: "machine-learning",
    title: "Machine Learning",
    description:
      "Supervised classification, decision trees, and probabilistic models with Python debugging labs.",
    status: "published",
    modules: [
      moduleOf("supervised", "Foundations of Supervised Learning"),
      moduleOf("classification", "Classification"),
      moduleOf("evaluation", "Generalization & Evaluation"),
    ],
  },
  {
    id: "probability",
    title: "Probability & Statistics",
    description:
      "Conditional probability, Bayes’ theorem, and discrete distributions for statistical inference.",
    status: "published",
    modules: [moduleOf("foundations", "Foundations")],
  },
  {
    id: "linear-algebra",
    title: "Linear Algebra for ML",
    description:
      "Vector norms, matrix operations, and eigendecomposition grounded in numerical stability.",
    status: "published",
    modules: [moduleOf("foundations", "Foundations")],
  },
];
const topicOf = (
  id: string,
  title: string,
  courseId: string,
  moduleId: string,
  summary: string,
  counts: [number, number, number],
  order: number,
  updated: string,
): Topic => ({
  id,
  title,
  courseId,
  moduleId,
  summary,
  quizCount: counts[0],
  debugCount: counts[1],
  caseMinutes: counts[2],
  order,
  updated,
  status: "published",
  version: "v1.0",
  objectives: [summary],
  lectureUrl: "",
  duration: 20,
  prerequisites: "Basic mathematical reasoning",
  language: "Python 3.11",
});
export const naiveBayes: Topic = {
  ...topicOf(
    "naive-bayes",
    "Naive Bayes",
    "machine-learning",
    "classification",
    "Apply Bayes’ theorem with conditional independence assumptions, handle zero-frequency features using Laplace smoothing, and compute log-probabilities to prevent numerical underflow.",
    [15, 5, 7],
    3,
    "2026-12-17",
  ),
  version: "v2.1",
  duration: 24,
  prerequisites: "Conditional Probability, Bayes’ Theorem",
  objectives: [
    "Derive posterior class probability under conditional independence",
    "Prevent zero-probability collapse with Laplace smoothing",
    "Convert likelihood products to log-sums for numerical stability",
  ],
  lesson: {
    problem:
      "An email filter must label messages spam or ham from word counts, but some words never appear in one class during training. How do we avoid a zero probability that wipes out the whole score?",
    explanation:
      "Naive Bayes applies Bayes' theorem and assumes words are conditionally independent given the class. The score is the class prior times each word's class-conditional probability. We compare sums of log-probabilities to avoid underflow, and Laplace smoothing adds a pseudocount so unseen words stay finite.",
    example: {
      title: "Smoothed spam score for \"offer\"",
      body:
        "With 4 spam emails (20 tokens, \"offer\" 3 times), 6 ham emails (60 tokens, \"offer\" once), a 10-word vocabulary and alpha = 1:\n\n- P(offer | spam) = (3 + 1) / (20 + 10) = 4/30 ≈ 0.133\n- P(offer | ham) = (1 + 1) / (60 + 10) = 2/70 ≈ 0.029\n\nWith priors 0.4 and 0.6, spam scores about -2.93 in log space and ham about -4.07, so spam wins without any zero term.",
      takeaway:
        "Compare sums of log-probabilities, and always smooth before taking the logarithm.",
    },
    quick_check: {
      question:
        "With alpha = 1, a 10-word vocabulary and 20 spam tokens, what is the smoothed probability of a word seen 3 times in spam?",
      options: ["4/30", "3/20", "3/30", "4/20"],
      correct: 0,
      explanation:
        "Laplace smoothing adds alpha to the count and alpha x vocabulary size to the denominator: (3 + 1) / (20 + 10) = 4/30.",
    },
  },
};
export const topics: Topic[] = [
  naiveBayes,
  topicOf(
    "decision-trees",
    "Decision Trees & Entropy",
    "machine-learning",
    "classification",
    "Use information gain to choose decision splits and control tree depth.",
    [4, 1, 5],
    2,
    "2026-12-12",
  ),
  topicOf(
    "logistic-regression",
    "Logistic Regression",
    "machine-learning",
    "classification",
    "Model binary outcomes using log-odds and the sigmoid function.",
    [4, 1, 5],
    1,
    "2026-12-05",
  ),
  topicOf(
    "linear-regression",
    "Linear Regression & Loss Functions",
    "machine-learning",
    "supervised",
    "Fit linear models and assess residual error.",
    [3, 0, 0],
    1,
    "2026-11-24",
  ),
  topicOf(
    "bias-variance",
    "Bias–Variance Tradeoff",
    "machine-learning",
    "supervised",
    "Recognize underfitting and overfitting from validation error.",
    [3, 0, 0],
    2,
    "2026-11-30",
  ),
  topicOf(
    "cross-validation",
    "Cross-Validation & Metrics",
    "machine-learning",
    "evaluation",
    "Estimate generalization and choose suitable evaluation metrics.",
    [3, 0, 0],
    1,
    "2026-12-15",
  ),
  topicOf(
    "bayes-theorem",
    "Bayes’ Theorem & Priors",
    "probability",
    "foundations",
    "Compute posterior probabilities from conditional evidence.",
    [3, 0, 0],
    1,
    "2026-11-28",
  ),
  topicOf(
    "conditional-independence",
    "Conditional Independence",
    "probability",
    "foundations",
    "Distinguish independence from conditional independence.",
    [3, 0, 0],
    2,
    "2026-11-21",
  ),
  topicOf(
    "matrix-norms",
    "Matrix Multiplication & Norms",
    "linear-algebra",
    "foundations",
    "Compute dot products, matrix products and vector norms.",
    [3, 0, 0],
    1,
    "2026-11-14",
  ),
];
type QuestionInput = [string, string[], Answer, string, string];
const questionBank = (prefix: string, rows: QuestionInput[]): Question[] =>
  rows.map(([stem, options, answer, explanation, concept], index) => ({
    id: `${prefix}-${index + 1}`,
    stem,
    options,
    answer,
    explanation,
    concept,
    difficulty: index < 3 ? "Easy" : "Intermediate",
  }));
export const questions = questionBank("nb", [
  [
    "What quantity does Naive Bayes estimate to classify a document?",
    [
      "Posterior class probability",
      "Euclidean distance",
      "Gradient magnitude",
      "Feature variance",
    ],
    0,
    "Classification selects the class with greatest posterior probability.",
    "Bayes’ theorem & priors",
  ],
  [
    "What assumption makes Naive Bayes computationally efficient?",
    [
      "All classes have equal probability",
      "Features are conditionally independent given the class",
      "Features are normally distributed",
      "The dataset has no noise",
    ],
    1,
    "Conditional independence lets the joint likelihood factor into a product of feature likelihoods.",
    "Conditional independence",
  ],
  [
    "Which term represents the class prior?",
    ["P(x|y)", "P(x)", "P(y)", "P(y|x)"],
    2,
    "P(y) is the probability of a class before observing features.",
    "Bayes’ theorem & priors",
  ],
  [
    "Why can the evidence P(x) be omitted when comparing classes?",
    [
      "It is always one",
      "It is identical for all candidate classes",
      "It depends on the class",
      "It is a prior",
    ],
    1,
    "The denominator is shared across all classes and cancels in the comparison.",
    "Bayes’ theorem & priors",
  ],
  [
    "Which variant models token occurrence counts?",
    ["Gaussian", "Bernoulli", "Multinomial", "Linear"],
    2,
    "Multinomial Naive Bayes models discrete feature counts.",
    "Model variants",
  ],
  [
    "Which assumptions hold in Gaussian Naive Bayes for continuous features?",
    [
      "Features are conditionally independent given the class",
      "Each continuous feature is modeled with a normal distribution",
      "All features share one global variance",
      "The prior must be uniform",
    ],
    [0, 1],
    "Gaussian Naive Bayes assumes conditional independence and models continuous values with per-class normal distributions.",
    "Model variants",
  ],
  [
    "What does Laplace smoothing prevent?",
    [
      "Class imbalance",
      "Zero-frequency collapse",
      "Overlapping classes",
      "Duplicate vocabulary",
    ],
    1,
    "Adding a positive pseudocount prevents a single unseen event from zeroing the likelihood.",
    "Laplace smoothing",
  ],
  [
    "Why use logarithms for likelihood products?",
    [
      "They increase model size",
      "They remove priors",
      "They turn products into stable sums",
      "They eliminate training",
    ],
    2,
    "Summing logs avoids multiplying tiny probabilities until floating point underflows.",
    "Log-probabilities",
  ],
  [
    "When are two features conditionally independent?",
    [
      "Their joint probability given class factors into their conditional marginals",
      "They have equal values",
      "They never occur together",
      "Their class labels are identical",
    ],
    0,
    "Conditional factorization holds separately for each class.",
    "Conditional independence",
  ],
  [
    "In a multinomial Naive Bayes spam filter using Laplace smoothing, what happens if an incoming token never appeared in the training corpus for class spam?",
    [
      "Posterior drops to zero",
      "The numerator becomes alpha, yielding a small non-zero probability normalized by total tokens + alpha × vocabulary size",
      "math.log raises a domain error",
      "The probability becomes 1.0",
    ],
    1,
    "The positive pseudocount gives unseen tokens a finite probability while vocabulary-wide normalization maintains the distribution.",
    "Laplace smoothing",
  ],
  [
    "Which denominator correctly normalizes add-alpha counts?",
    [
      "total + alpha",
      "vocab_size",
      "total + alpha × vocab_size",
      "total × alpha",
    ],
    2,
    "Each of the vocabulary entries receives an alpha pseudocount.",
    "Laplace smoothing",
  ],
  [
    "Why does production Naive Bayes sum log-probabilities?",
    [
      "To speed up tokenization",
      "To avoid numerical underflow",
      "To ignore rare words",
      "To remove correlation",
    ],
    1,
    "Tiny likelihood products can underflow to zero, whereas their logs can be added safely.",
    "Log-probabilities",
  ],
  [
    "How does a repeated token affect multinomial log-likelihood?",
    [
      "It contributes once per occurrence",
      "It is discarded",
      "It resets the class prior",
      "It subtracts one from the vocabulary",
    ],
    0,
    "Multinomial features are counts, so repeated evidence contributes repeatedly.",
    "Model variants",
  ],
  [
    "What tends to happen as smoothing alpha increases?",
    [
      "Rare estimates become more extreme",
      "Class likelihoods move toward a uniform distribution",
      "All classes disappear",
      "The denominator shrinks",
    ],
    1,
    "Stronger pseudocounts shrink the observed distribution toward uniformity.",
    "Laplace smoothing",
  ],
  [
    "How does log(P(ham)) affect prediction under class imbalance?",
    [
      "It favors rare classes always",
      "It contributes the prior odds before observing tokens",
      "It is ignored",
      "It equals vocabulary size",
    ],
    1,
    "The class prior incorporates baseline frequency, influencing the posterior score.",
    "Bayes’ theorem & priors",
  ],
]);
const starter = `import math\n\ndef log_likelihood(tokens, counts, total_words, vocab_size, alpha=1.0):\n    """Return total log-likelihood of tokens under a class."""\n    total_log_prob = 0.0\n    for token in tokens:\n        count = counts.get(token, 0)\n        # Bug: unseen tokens have zero probability\n        prob = count / total_words\n        total_log_prob += math.log(prob)\n    return total_log_prob\n`;
export const challenges: Challenge[] = [
  {
    id: "nb-dbg-01",
    title: "Fix unseen token log-likelihood crash",
    concept: "Laplace smoothing",
    description:
      "The starter function computes a document log-likelihood, but fails with a ValueError whenever a token has never appeared in training.",
    expected:
      "Return the sum of math.log((count + alpha) / (total_words + alpha * vocab_size)) for every token.",
    starter,
    solution: starter
      .replace(
        "prob = count / total_words",
        "prob = (count + alpha) / (total_words + alpha * vocab_size)",
      )
      .replace("    # Bug: unseen tokens have zero probability\n", ""),
    hints: [
      "When counts.get(token, 0) is zero, math.log(0) is undefined.",
      "Adding alpha to every vocabulary count requires adding alpha × vocab_size to the denominator.",
    ],
    checks: ["count+alpha", "total_words+alpha*vocab_size"],
    tests: [
      "Seen tokens only",
      "Unseen token handling",
      "Empty document",
      "Custom alpha",
      "Repeated tokens",
      "Large vocabulary",
    ],
  },
  {
    id: "nb-dbg-02",
    title: "Class prior base-rate log",
    concept: "Bayes’ theorem & priors",
    description:
      "The classifier adds a raw class prior to log-likelihood. Put both terms into the same log space.",
    expected: "Return log(prior) + likelihood.",
    starter:
      "import math\n\ndef score(prior, likelihood):\n    return prior + likelihood\n",
    solution:
      "import math\n\ndef score(prior, likelihood):\n    return math.log(prior) + likelihood\n",
    hints: [
      "A raw probability and a log probability have different units.",
      "Apply math.log to prior before addition.",
    ],
    checks: ["math.log(prior)+likelihood"],
    tests: [
      "Balanced classes",
      "Imbalanced classes",
      "Rare class",
      "Log likelihood",
    ],
  },
  {
    id: "nb-dbg-03",
    title: "Log-sum-exp posterior normalization",
    concept: "Log-probabilities",
    description:
      "Exponentiating large log scores can overflow. Shift by the maximum log score first.",
    expected: "Return normalized probabilities using stable exponentials.",
    starter:
      "import math\n\ndef normalize(scores):\n    values = [math.exp(s) for s in scores]\n    return [v / sum(values) for v in values]\n",
    solution:
      "import math\n\ndef normalize(scores):\n    maximum = max(scores)\n    values = [math.exp(s - maximum) for s in scores]\n    return [v / sum(values) for v in values]\n",
    hints: [
      "Subtracting a constant from logits preserves their relative probabilities.",
      "Use max(scores) as the constant.",
    ],
    checks: ["max(scores)", "math.exp(s-maximum)"],
    tests: ["Small scores", "Large scores", "Negative scores", "Equal scores"],
  },
  {
    id: "nb-dbg-04",
    title: "Laplace alpha regularization",
    concept: "Laplace smoothing",
    description:
      "Smoothing uses a hard-coded one instead of the supplied alpha.",
    expected: "Use alpha in both numerator and denominator.",
    starter:
      "def probability(count, total, vocab, alpha):\n    return (count + 1) / (total + vocab)\n",
    solution:
      "def probability(count, total, vocab, alpha):\n    return (count + alpha) / (total + alpha * vocab)\n",
    hints: [
      "The function accepts a configurable pseudocount.",
      "Every vocabulary entry contributes alpha.",
    ],
    checks: ["count+alpha", "total+alpha*vocab"],
    tests: ["Alpha one", "Alpha half", "Alpha two", "Zero count"],
  },
  {
    id: "nb-dbg-05",
    title: "Multinomial argmax tie-breaking",
    concept: "Model variants",
    description:
      "The current code selects the lowest class score. Choose the most probable class.",
    expected: "Return the class with the largest score.",
    starter: "def predict(scores):\n    return min(scores, key=scores.get)\n",
    solution: "def predict(scores):\n    return max(scores, key=scores.get)\n",
    hints: [
      "Greater log probability means greater probability.",
      "Use max with the score lookup as its key.",
    ],
    checks: ["max(scores,key=scores.get)"],
    tests: ["Spam wins", "Ham wins", "Tie", "Negative scores"],
  },
];
export const caseStudy: CaseStudy = {
  title: "High-Throughput Email Triage with Multinomial Naive Bayes",
  sector: "Email & Messaging Systems",
  updated: "2026-12-10",
  kind: "Illustrative",
  summary:
    "A tiered email filtering architecture uses log-space Naive Bayes as a fast first-pass filter before more expensive classifiers.",
  problem:
    "An SMTP ingress gateway must accept, quarantine, or route incoming messages within a strict latency budget. Keyword blocklists break down when senders obfuscate terms. Heavy classifiers consume substantial compute at peak traffic.",
  architecture:
    "Tokenize header and body n-grams, score using class log-odds, route uncertain messages to a second-stage classifier, and update token counts from feedback.",
  implementation:
    "Predictable inference scales with the number of tokens. Incremental count updates incorporate new campaigns. Auditable log-odds show which terms influence a quarantine decision.",
  alternatives:
    "Logistic regression can calibrate feature weights but requires training updates. Transformer encoders model context with higher compute cost. Naive Bayes provides a simple baseline for high-volume triage.",
  limitations:
    "Correlated words can be double-counted and benign-word stuffing can dilute phishing evidence. Evaluate thresholds against representative validation messages and monitor calibration.",
  reflection:
    "If an attacker appends 200 benign corporate words to a phishing email, why does summing log-likelihoods shift the prediction toward ham, and how would you mitigate it?",
  alt: "Four stages from email tokenization to scoring, triage and incremental count updates.",
  sources: [
    {
      title: "Graham — A Plan for Spam",
      url: "https://paulgraham.com/spam.html",
    },
  ],
};
const basicBanks: Record<string, QuestionInput[]> = {
  "decision-trees": [
    [
      "What does entropy measure?",
      ["Impurity", "Depth", "Latency", "Variance only"],
      0,
      "Entropy measures uncertainty in class labels.",
      "Entropy",
    ],
    [
      "Which split has the greatest information gain?",
      [
        "The deepest split",
        "The split reducing entropy most",
        "The smallest leaf",
        "The last feature",
      ],
      1,
      "Information gain is the reduction in weighted entropy.",
      "Information gain",
    ],
    [
      "How can overfitting be reduced?",
      [
        "Increase depth indefinitely",
        "Remove validation",
        "Prune the tree",
        "Duplicate labels",
      ],
      2,
      "Pruning limits unnecessary complexity.",
      "Regularization",
    ],
    [
      "A pure node has entropy of what?",
      ["1", "2", "0", "Undefined"],
      2,
      "A pure node has no uncertainty.",
      "Entropy",
    ],
  ],
  "logistic-regression": [
    [
      "What does sigmoid output?",
      [
        "A probability between zero and one",
        "An integer",
        "A matrix",
        "An unbounded score",
      ],
      0,
      "Sigmoid maps real values to (0, 1).",
      "Sigmoid",
    ],
    [
      "Which loss is typical?",
      [
        "Squared error only",
        "Cross entropy",
        "Tree impurity",
        "Cosine distance",
      ],
      1,
      "Binary cross-entropy is the negative log likelihood.",
      "Loss",
    ],
    [
      "What is influenced by the decision threshold?",
      [
        "Feature dimension",
        "Classification decisions",
        "Training size",
        "Learning rate",
      ],
      1,
      "Thresholding probabilities produces predicted labels.",
      "Thresholds",
    ],
    [
      "What reduces large weights?",
      ["L2 regularization", "More classes", "Random labels", "Zero features"],
      0,
      "L2 penalizes squared coefficient magnitude.",
      "Regularization",
    ],
  ],
  "linear-regression": [
    [
      "What does a residual measure?",
      [
        "Prediction minus observation",
        "Class prior",
        "Feature count",
        "Learning rate",
      ],
      0,
      "Residuals are prediction errors.",
      "Residuals",
    ],
    [
      "What does MSE average?",
      ["Absolute labels", "Squared errors", "Feature counts", "Class odds"],
      1,
      "MSE is mean squared error.",
      "Loss",
    ],
    [
      "What is a linear model?",
      [
        "A weighted sum plus intercept",
        "A tree",
        "A histogram",
        "A class count",
      ],
      0,
      "Linear regression uses an affine prediction.",
      "Models",
    ],
  ],
  "bias-variance": [
    [
      "High bias typically causes what?",
      ["Underfitting", "Perfect fit", "Underflow", "Data leakage"],
      0,
      "High bias limits model expressiveness.",
      "Bias",
    ],
    [
      "High variance is associated with?",
      [
        "Overfitting",
        "Constant predictions",
        "No training",
        "Zero error always",
      ],
      0,
      "High variance produces sensitive fits.",
      "Variance",
    ],
    [
      "How can validation help?",
      [
        "Estimate generalization",
        "Increase leakage",
        "Remove features always",
        "Guarantee perfection",
      ],
      0,
      "Validation assesses unseen data.",
      "Evaluation",
    ],
  ],
  "cross-validation": [
    [
      "What is held out in cross-validation?",
      ["A fold", "All features", "All labels", "The model"],
      0,
      "Each fold serves as a validation set.",
      "Validation",
    ],
    [
      "What measures correctly positive predictions among predicted positives?",
      ["Recall", "Precision", "Entropy", "Variance"],
      1,
      "Precision equals TP/(TP+FP).",
      "Metrics",
    ],
    [
      "Why stratify folds?",
      [
        "Preserve class balance",
        "Sort test labels",
        "Increase leakage",
        "Avoid training",
      ],
      0,
      "Stratification preserves class proportions.",
      "Validation",
    ],
  ],
  "bayes-theorem": questions
    .slice(0, 3)
    .map((q) => [q.stem, q.options, q.answer, q.explanation, q.concept]),
  "conditional-independence": [questions[1], questions[8], questions[4]]
    .filter(Boolean)
    .map((q) => [q.stem, q.options, q.answer, q.explanation, q.concept]),
  "matrix-norms": [
    [
      "What is the L2 norm of (3, 4)?",
      ["5", "7", "25", "1"],
      0,
      "The Euclidean norm is sqrt(9+16).",
      "Norms",
    ],
    [
      "What must match to multiply two matrices?",
      ["Inner dimensions", "Outer dimensions", "All entries", "Row names"],
      0,
      "A(m×n) times B(n×p) requires equal inner dimensions.",
      "Matrix products",
    ],
    [
      "A dot product is what?",
      [
        "Sum of elementwise products",
        "Maximum element",
        "Matrix inverse",
        "Vector length only",
      ],
      0,
      "Multiply corresponding entries and sum them.",
      "Dot product",
    ],
  ],
};
export const emptyCase: CaseStudy = {
  title: "",
  sector: "",
  updated: "",
  kind: "Illustrative",
  summary: "",
  problem: "",
  architecture: "",
  implementation: "",
  alternatives: "",
  limitations: "",
  reflection: "",
  alt: "",
  sources: [],
};
const draftFor = (topic: Topic): Draft => ({
  topic,
  questions:
    topic.id === "naive-bayes"
      ? questions
      : questionBank(topic.id, basicBanks[topic.id] ?? []),
  challenges: topic.id === "naive-bayes" ? challenges : [],
  caseStudy:
    topic.id === "naive-bayes"
      ? caseStudy
      : {
          ...emptyCase,
          title: `${topic.title} in practice`,
          sector: "Applied machine learning",
          summary: topic.summary,
          problem:
            "A team must select a reliable model and measure how it generalizes to new observations.",
          architecture:
            "Prepare training data, fit the model, evaluate on held-out data, and monitor errors after deployment.",
          implementation: topic.summary,
          alternatives:
            "Compare the baseline with a more complex model on a held-out dataset.",
          limitations:
            "Deployment data may differ from training data. Monitor shifts and retrain when needed.",
          reflection:
            "What evidence would you require before deploying this model?",
          updated: topic.updated,
          alt: "Model training and evaluation workflow",
        },
});
export const initialState = (): MockState => {
  const now = new Date();
  const future = new Date(now);
  future.setDate(future.getDate() + 3);
  const reviewDate = now.toISOString().slice(0, 10);
  const laterDate = future.toISOString().slice(0, 10);
  const live = Object.fromEntries(
    topics.map((t) => {
      const draft = draftFor(t);
      return [
        t.id,
        { ...draft, topic: { ...t, debugCount: draft.challenges.length } },
      ];
    }),
  );
  const actualTopics = topics.map((t) => live[t.id].topic);
  const studioTopics: Topic[] = [
    {
      ...topicOf(
        "support-vector-machines",
        "Support Vector Machines",
        "machine-learning",
        "classification",
        "Choose a maximum-margin decision boundary and understand kernel mappings.",
        [0, 0, 0],
        4,
        "2026-12-15",
      ),
      status: "draft",
      version: "v0.3",
    },
    {
      ...topicOf(
        "perceptron",
        "Perceptron Baseline",
        "machine-learning",
        "classification",
        "Use a linear decision boundary and update weights after prediction errors.",
        [0, 0, 0],
        5,
        "2026-11-19",
      ),
      status: "archived",
    },
  ];
  const allTopics = [...actualTopics, ...studioTopics];
  return {
    user: demoUsers.student,
    courses,
    topics: allTopics,
    live,
    drafts: Object.fromEntries(
      allTopics.map((t) => [
        t.id,
        {
          ...(live[t.id] ?? { ...draftFor(t), caseStudy: emptyCase }),
          topic: { ...t, version: t.id === "naive-bayes" ? "v2.2" : t.version },
        },
      ]),
    ),
    attempts: [
      {
        id: "nb-saved",
        topicId: "naive-bayes",
        mode: "test",
        questionIds: questions.map((q) => q.id),
        questions,
        releaseVersion: naiveBayes.version,
        answers: Object.fromEntries(
          questions.slice(0, 9).map((q) => [q.id, q.answer]),
        ),
        flags: [],
        confidence: {},
        index: 9,
        started: "2026-12-18T08:00:00",
        timed: false,
      },
    ],
    debug: {},
    read: [],
    reflections: {},
    review: [9, 11, 13, 14]
      .map(
        (i): ReviewItem => ({
          id: `review-${i}`,
          topicId: "naive-bayes",
          activity: "quiz" as const,
          itemId: questions[i].id,
          title: questions[i].stem,
          concept: questions[i].concept,
          question: questions[i],
          due: i >= 13 ? laterDate : reviewDate,
        }),
      )
      .concat([
        {
          id: "review-debug",
          topicId: "naive-bayes",
          activity: "debug",
          itemId: challenges[0].id,
          title: challenges[0].title,
          concept: challenges[0].concept,
          due: reviewDate,
        },
      ]),
    settings: { delay: 250, fail: false },
    deletionRequested: false,
    checklistItems: {
      "naive-bayes": {
        "industry:0:case-1": true,
        "industry:0:case-2": true,
        "industry:1:case-1": true,
        "interview:0:iq-1": true,
        "interview:0:iq-2": true,
        "interview:0:iq-3": true,
        "interview:0:iq-4": true,
        "interview:0:iq-5": true,
        "interview:0:iq-6": true,
        "interview:1:iq-1": true,
        "interview:1:iq-2": true,
        "interview:1:iq-3": true,
      },
      "linear-regression": {
        "industry:0:case-1": true,
        "interview:0:iq-1": true,
        "interview:0:iq-2": true,
      },
    },
  };
};
