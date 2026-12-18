import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { useEffect } from "react";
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
  CourseOverview,
  TopicWorkspace,
} from "../features/catalog/Catalog";
import {
  Dashboard,
  ProgressPage,
  ReviewQueue,
} from "../features/progress/Progress";
import { QuizSetup, QuizRunner, QuizResults } from "../features/quiz/Quiz";
import { DebugLab, DebugSummary } from "../features/debug/Debug";
import { IndustryReader } from "../features/industry/Industry";
import { AccountSettings, Recovery, SignIn } from "../features/auth/Auth";
import {
  Analytics,
  CaseEditor,
  CsvImporter,
  Publish,
  Structure,
  TopicDetails,
  TopicManager,
} from "../features/admin/Admin";
import { Card, LinkButton } from "../components/ui";
import { useMock } from "./MockStateContext";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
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
  const { state } = useMock();
  return state.user ? children : <Unavailable code={403} />;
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
          <Route path="*" element={<Unavailable />} />
        </Route>
        <Route element={<StudentShell />}>
          <Route path="library" element={<Library />} />
          <Route path="courses/:courseId" element={<CourseOverview />} />
          <Route path="topics/:topicId" element={<TopicWorkspace />} />
          <Route
            path="dashboard"
            element={
              <StudentAccess>
                <Dashboard />
              </StudentAccess>
            }
          />
          <Route
            path="review"
            element={
              <StudentAccess>
                <ReviewQueue />
              </StudentAccess>
            }
          />
          <Route
            path="progress"
            element={
              <StudentAccess>
                <ProgressPage />
              </StudentAccess>
            }
          />
          <Route path="settings" element={<AccountSettings />} />
        </Route>
        <Route element={<FocusShell />}>
          <Route path="topics/:topicId/quiz" element={<QuizSetup />} />
          <Route
            path="topics/:topicId/quiz/run/:attemptId"
            element={<QuizRunner />}
          />
          <Route
            path="topics/:topicId/quiz/results/:attemptId"
            element={<QuizResults />}
          />
          <Route path="topics/:topicId/debug" element={<DebugLab />} />
          <Route
            path="topics/:topicId/debug/summary"
            element={<DebugSummary />}
          />
          <Route path="topics/:topicId/case" element={<IndustryReader />} />
        </Route>
        <Route path="auth" element={<AuthShell />}>
          <Route path="sign-in" element={<SignIn />} />
          <Route path="recovery" element={<Recovery />} />
        </Route>
        <Route path="admin" element={<AdminShell />}>
          <Route index element={<TopicManager />} />
          <Route path="topics" element={<TopicManager />} />
          <Route path="structure" element={<Structure />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="topics/:topicId/details" element={<TopicDetails />} />
          <Route
            path="topics/:topicId/mcqs"
            element={<CsvImporter kind="quiz" />}
          />
          <Route
            path="topics/:topicId/debug"
            element={<CsvImporter key="debug" kind="debug" />}
          />
          <Route path="topics/:topicId/industry" element={<CaseEditor />} />
          <Route path="topics/:topicId/publish" element={<Publish />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
