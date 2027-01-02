import {
  BrowserRouter,
  Route,
  Routes,
  Navigate,
  useParams,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import { lazy, Suspense, useEffect } from "react";
import {
  AdminShell,
  AuthShell,
  FocusShell,
  PublicShell,
  StudentShell,
} from "../layouts/Shells";
import {
  Landing,
  Library,
  Explore,
  CourseOverview,
  TopicWorkspace,
} from "../features/catalog/Catalog";
import { Dashboard, ProgressPage } from "../features/progress/Progress";
import { QuizSetup, QuizRunner, QuizResults } from "../features/quiz/Quiz";
import {
  LiveQuizSetup,
  LiveQuizRunner,
  LiveQuizResults,
} from "../features/quiz/LiveQuiz";
import { LiveMcqAdmin, LiveQuizTopics } from "../features/admin/LiveMcqAdmin";
import { DebugLab, DebugSummary } from "../features/debug/Debug";
import { LiveDebugLab, LiveDebugSummary } from "../features/debug/LiveDebug";
import { LiveDashboard, LiveProgressPage, LiveAnalytics } from "../features/progress/LiveProgress";
import { LiveCourseMasteryProgress, MockCourseMasteryProgress } from "../features/progress/CourseProgressPage";
import { LiveModuleMasteryProgress, MockModuleMasteryProgress } from "../features/progress/ModuleProgressPage";
import { LiveTopicProgress, MockTopicProgress } from "../features/progress/TopicProgressPage";
import { LiveDebugAdmin } from "../features/admin/LiveDebugAdmin";
import { LiveIndustryAdmin } from "../features/admin/LiveIndustryAdmin";
import { LivePublish } from "../features/admin/LivePublish";
import { IndustryReader } from "../features/industry/Industry";
import { AccountSettings, Recovery, SignIn } from "../features/auth/Auth";
import { EmailVerified } from "../features/auth/EmailVerified";
import {
  ChangelogPage, FeedbackInbox, FeedbackPage, HelpPage, PreferencesPage, WorkspaceAccessPage,
} from "../features/workspace/WorkspacePages";
import {
  Analytics,
  CaseEditor,
  CsvImporter,
  Publish,
  Structure,
  TopicDetails,
  TopicManager,
} from "../features/admin/Admin";
import { AsyncState, Card, LinkButton } from "../components/ui";
import { useMock } from "./MockStateContext";
import { isSupabaseConfigured } from "../lib/supabase/client";

const LiveCatalogManager = lazy(() =>
  import("../features/admin/LiveCatalogManager").then(module => ({ default: module.LiveCatalogManager })),
);
const StudentActivity = lazy(() =>
  import("../features/admin/StudentActivity").then(module => ({ default: module.StudentActivity })),
);

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const target = hash ? document.getElementById(hash.slice(1)) : null;
      if (target) target.scrollIntoView({ block: "start" });
      else window.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, hash]);
  return null;
}
function Unavailable({ code = 404 }: { code?: number }) {
  return (
    <Card className="empty error-page">
      <span className="eyebrow">{code}</span>
      <h1>
        {code === 403
          ? "Sign in required"
          : code === 500
            ? "Service unavailable"
            : "Page not found"}
      </h1>
      <p>
        {code === 403
          ? "Sign in to access your saved learning workspace."
          : code === 500
            ? "The service is temporarily unavailable. Try again shortly."
            : "The page may have moved or the content may be unavailable."}
      </p>
      <div className="row wrap">
        <LinkButton to={code === 403 ? "/auth/sign-in" : "/library"}>
          {code === 403 ? "Sign in" : "Back to library"}
        </LinkButton>
        <LinkButton variant="secondary" to="/">
          Home
        </LinkButton>
      </div>
    </Card>
  );
}
function StudentAccess({ children }: { children: React.ReactNode }) {
  const { state, liveAuth } = useMock();
  if (isSupabaseConfigured && liveAuth.loading)
    return <AsyncState kind="loading" title="Checking your session" />;
  if (isSupabaseConfigured && liveAuth.error)
    return (
      <AsyncState
        kind="error"
        title="Session unavailable"
        detail={liveAuth.error}
        retry={liveAuth.refreshProfile}
      />
    );
  return state.user ? children : <Unavailable code={403} />;
}

function ActivityEditor() {
  const [params] = useSearchParams();
  const step = params.get("step");
  if (step === "industry")
    return isSupabaseConfigured ? <LiveIndustryAdmin /> : <CaseEditor />;
  const debug = step === "debug";
  if (isSupabaseConfigured)
    return debug ? <LiveDebugAdmin /> : <LiveMcqAdmin />;
  return (
    <CsvImporter
      key={debug ? "debug" : "quiz"}
      kind={debug ? "debug" : "quiz"}
    />
  );
}
function LiveTopicDetailsRedirect() {
  const { topicId } = useParams();
  return <Navigate replace to={`/admin/structure?editTopic=${encodeURIComponent(topicId ?? "")}`} />;
}
export function AppRouter() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <Routes>
        <Route element={<PublicShell />}>
          <Route index element={<Landing />} />
          <Route path="preferences" element={<PreferencesPage />} />
          <Route path="changelog" element={<ChangelogPage />} />
          <Route path="help" element={<HelpPage />} />
          <Route path="feedback" element={<FeedbackPage />} />
          <Route path="workspace-access" element={<WorkspaceAccessPage />} />
          <Route path="*" element={<Unavailable />} />
        </Route>
        <Route element={<StudentShell />}>
          <Route path="library" element={<StudentAccess><Library /></StudentAccess>} />
          <Route path="explore" element={<Explore />} />
          <Route path="courses/:courseId" element={<CourseOverview />} />
          <Route path="topics/:topicId" element={<TopicWorkspace />} />
          <Route
            path="dashboard"
            element={
              <StudentAccess>
                {isSupabaseConfigured ? <LiveDashboard /> : <Dashboard />}
              </StudentAccess>
            }
          />
          <Route path="review" element={<Navigate replace to="/dashboard" />} />
          <Route path="review/*" element={<Navigate replace to="/dashboard" />} />
          <Route
            path="progress"
            element={
              <StudentAccess>
                {isSupabaseConfigured ? <LiveProgressPage /> : <ProgressPage />}
              </StudentAccess>
            }
          />
          <Route path="progress/courses/:courseId" element={<StudentAccess>{isSupabaseConfigured ? <LiveCourseMasteryProgress /> : <MockCourseMasteryProgress />}</StudentAccess>} />
          <Route path="progress/courses/:courseId/modules/:moduleId" element={<StudentAccess>{isSupabaseConfigured ? <LiveModuleMasteryProgress /> : <MockModuleMasteryProgress />}</StudentAccess>} />
          <Route path="progress/courses/:courseId/modules/:moduleId/topics/:topicId" element={<StudentAccess>{isSupabaseConfigured ? <LiveTopicProgress /> : <MockTopicProgress />}</StudentAccess>} />
          <Route path="settings" element={<AccountSettings />} />
        </Route>
        <Route element={<FocusShell />}>
          <Route
            path="topics/:topicId/quiz"
            element={isSupabaseConfigured ? <LiveQuizSetup /> : <QuizSetup />}
          />
          <Route
            path="topics/:topicId/quiz/run/:attemptId"
            element={isSupabaseConfigured ? <LiveQuizRunner /> : <QuizRunner />}
          />
          <Route
            path="topics/:topicId/quiz/results/:attemptId"
            element={
              isSupabaseConfigured ? <LiveQuizResults /> : <QuizResults />
            }
          />
          <Route
            path="learn/:courseSlug/:topicSlug/quiz"
            element={isSupabaseConfigured ? <LiveQuizSetup /> : <QuizSetup />}
          />
          <Route
            path="learn/:courseSlug/:topicSlug/quiz/:attemptId"
            element={isSupabaseConfigured ? <LiveQuizRunner /> : <QuizRunner />}
          />
          <Route
            path="learn/:courseSlug/:topicSlug/quiz/:attemptId/result"
            element={
              isSupabaseConfigured ? <LiveQuizResults /> : <QuizResults />
            }
          />
          <Route
            path="topics/:topicId/debug"
            element={isSupabaseConfigured ? <LiveDebugLab /> : <DebugLab />}
          />
          <Route
            path="topics/:topicId/debug/summary"
            element={
              isSupabaseConfigured ? <LiveDebugSummary /> : <DebugSummary />
            }
          />
          <Route
            path="learn/:courseSlug/:topicSlug/debug"
            element={isSupabaseConfigured ? <LiveDebugLab /> : <DebugLab />}
          />
          <Route
            path="learn/:courseSlug/:topicSlug/debug/result"
            element={
              isSupabaseConfigured ? <LiveDebugSummary /> : <DebugSummary />
            }
          />
          <Route path="topics/:topicId/case" element={<IndustryReader />} />
          <Route
            path="learn/:courseSlug/:topicSlug/industry"
            element={<IndustryReader />}
          />
        </Route>
        <Route path="auth" element={<AuthShell />}>
          <Route index element={<SignIn />} />
          <Route path="sign-in" element={<SignIn />} />
          <Route path="verified" element={<EmailVerified />} />
          <Route path="recovery" element={<Recovery />} />
          <Route path="reset" element={<Recovery />} />
        </Route>
        <Route path="admin" element={<AdminShell />}>
          <Route
            index
            element={
              isSupabaseConfigured ? <LiveQuizTopics /> : <TopicManager />
            }
          />
          <Route
            path="topics"
            element={
              isSupabaseConfigured ? <LiveQuizTopics /> : <TopicManager />
            }
          />
          <Route
            path="topics/:topicId/mcqs"
            element={
              isSupabaseConfigured ? (
                <LiveMcqAdmin />
              ) : (
                <CsvImporter kind="quiz" />
              )
            }
          />
          <Route path="topics/:topicId/edit" element={<ActivityEditor />} />
          <Route
            path="topics/:topicId/industry"
            element={
              isSupabaseConfigured ? <LiveIndustryAdmin /> : <CaseEditor />
            }
          />
          <Route
            path="topics/:topicId/preview"
            element={isSupabaseConfigured ? <LivePublish /> : <Publish />}
          />
          <Route
            path="topics/:topicId/publish"
            element={isSupabaseConfigured ? <LivePublish /> : <Publish />}
          />
          <Route
            path="topics/:topicId/debug"
            element={
              isSupabaseConfigured ? (
                <LiveDebugAdmin />
              ) : (
                <CsvImporter key="debug" kind="debug" />
              )
            }
          />
          <Route path="structure" element={isSupabaseConfigured ? <Suspense fallback={<AsyncState kind="loading" title="Loading catalog manager" />}><LiveCatalogManager /></Suspense> : <Structure />} />
          <Route path="topics/:topicId/details" element={isSupabaseConfigured ? <LiveTopicDetailsRedirect /> : <TopicDetails />} />
          <Route path="analytics" element={isSupabaseConfigured ? <LiveAnalytics /> : <Analytics />} />
          <Route path="feedback" element={<FeedbackInbox />} />
          <Route path="activity" element={<Suspense fallback={<AsyncState kind="loading" title="Loading student activity" />}><StudentActivity /></Suspense>} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
