export type Activity = "quiz" | "debug" | "industry";
export type Role = "student" | "admin";
export type TopicStatus = "published" | "draft" | "archived";
export interface User {
  name: string;
  email: string;
  role: Role;
}
export interface Course {
  id: string;
  title: string;
  description: string;
  modules: Module[];
  status: TopicStatus;
}
export interface Module {
  id: string;
  title: string;
  description: string;
}
export interface LessonExample {
  title: string;
  body: string;
  takeaway?: string;
}
export interface LessonQuickCheck {
  question: string;
  options: string[];
  correct: number;
  explanation: string;
}
export interface Lesson {
  problem: string;
  explanation: string;
  example: LessonExample;
  quick_check: LessonQuickCheck;
}
export interface Topic {
  id: string;
  slug?: string;
  courseId: string;
  moduleId: string;
  title: string;
  summary: string;
  objectives: string[];
  lectureUrl: string;
  duration: number;
  prerequisites: string;
  order: number;
  language: string;
  updated: string;
  status: TopicStatus;
  version: string;
  quizCount: number;
  debugCount: number;
  caseMinutes: number;
  lesson?: Lesson | null;
}
export interface Question {
  id: string;
  stem: string;
  options: string[];
  answer: Answer;
  explanation: string;
  concept: string;
  difficulty: "Easy" | "Intermediate" | "Advanced";
}
export type Answer = number | number[];
export type QuizMode = "practice" | "test";
export interface QuizAttempt {
  id: string;
  topicId: string;
  mode: QuizMode;
  questionIds: string[];
  questions?: Question[];
  releaseVersion?: string;
  guest?: boolean;
  answers: Record<string, Answer>;
  flags: string[];
  confidence: Record<string, string>;
  index: number;
  started: string;
  updatedAt?: string;
  completed?: string;
  score?: number;
  timed: boolean;
}
export interface Challenge {
  id: string;
  title: string;
  concept: string;
  description: string;
  expected: string;
  starter: string;
  solution: string;
  hints: string[];
  checks: string[];
  tests: string[];
}
export interface DebugWork {
  code: string;
  hints: number;
  assisted: boolean;
  passed: number;
  submitted: boolean;
  ran?: boolean;
  revealed?: boolean;
}
export interface CaseStudy {
  title: string;
  sector: string;
  updated: string;
  kind: "Documented" | "Illustrative";
  summary: string;
  problem: string;
  architecture: string;
  implementation: string;
  alternatives: string;
  limitations: string;
  reflection: string;
  alt: string;
  image?: string;
  sources: {
    title: string;
    url: string;
    published_at?: string | null;
    accessed_at?: string | null;
  }[];
}
export interface ReviewItem {
  id: string;
  topicId: string;
  activity: "quiz" | "debug";
  itemId: string;
  title: string;
  concept: string;
  due: string;
  question?: Question;
}
export interface Draft {
  topic: Topic;
  questions: Question[];
  challenges: Challenge[];
  caseStudy: CaseStudy;
}
export interface MockState {
  user: User | null;
  courses: Course[];
  topics: Topic[];
  drafts: Record<string, Draft>;
  live: Record<string, Draft>;
  attempts: QuizAttempt[];
  debug: Record<string, Record<string, DebugWork>>;
  read: string[];
  firstCaseReads?: Record<string, string>;
  reviewRetries?: string[];
  reflections: Record<string, string>;
  review: ReviewItem[];
  settings: { delay: number; fail: boolean };
  deletionRequested: boolean;
}
