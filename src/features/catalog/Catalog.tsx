import { useEffect, useState } from "react";
import { LessonPanel } from "./Lesson";
import {
  BookOpen,
  Code2,
  ClipboardList,
  ArrowRight,
  ExternalLink,
  Copy,
  Search,
  ChevronDown,
  Play,
  CheckCircle2,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { useMock } from "../../app/MockStateContext";
import {
  ActivityCard,
  AsyncState,
  Button,
  Card,
  Dialog,
  LinkButton,
  PageTitle,
  ProgressStrip,
  TopicCard,
  formatDate,
} from "../../components/ui";
import type { Topic } from "../../types";
import { visibleAttempts } from "../../services/api";
import { useCatalog } from "./useCatalog";
import { findCatalogTopic } from "../../services/api/catalogAdapter";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import { enrollmentAdapter } from "../../services/api/enrollmentAdapter";

export function Landing() {
  const { result, retry } = useCatalog();
  const catalog = result.status === "ready" ? result.data : undefined;
  const featuredCourse =
    catalog?.courses.find(
      (course) =>
        course.id === "machine-learning" && course.status === "published",
    ) ?? catalog?.courses.find((course) => course.status === "published");
  const published =
    catalog?.topics.filter((topic) => topic.status === "published") ?? [];
  const latest = [...published].sort((a, b) =>
    b.updated.localeCompare(a.updated),
  )[0];
  const naiveBayes = findCatalogTopic(published, "naive-bayes");
  return (
    <>
      <section className="landing-hero">
        <div className="eyebrow">LYCEUMX · ACADEMIC WORKSPACE</div>
        <h1>
          Learn it. Debug it.
          <br />
          <em>Apply it.</em>
        </h1>
        <p>
          A focused academic workspace connecting lecture concepts to
          multiple-choice checks, Python debugging challenges, and real-world
          engineering case studies.
        </p>
        <div className="row wrap">
          <LinkButton to="/explore">
            Explore courses <ArrowRight size={18} />
          </LinkButton>
          {naiveBayes && (
            <LinkButton to={`/topics/${naiveBayes.id}`} variant="secondary">
              Open {naiveBayes.title}
            </LinkButton>
          )}
        </div>
      </section>
      <section className="section">
        <h2>How each topic works</h2>
        <div className="grid three">
          {[
            [
              ClipboardList,
              "1. Learn it",
              isSupabaseConfigured
                ? "Explore the published assessment catalog for each available topic."
                : "Check lecture understanding with concise multiple-choice quizzes and immediate answer explanations. Guest sample questions open without sign-in.",
            ],
            [
              Code2,
              "2. Debug it",
              "Fix realistic Python implementation bugs, from zero-frequency smoothing traps to floating-point underflow.",
            ],
            [
              BookOpen,
              "3. Apply it",
              "Read short engineering case studies showing how algorithms behave under production constraints.",
            ],
          ].map(([Icon, title, description]) => {
            const Component = Icon as typeof BookOpen;
            return (
              <Card key={title as string}>
                <span className="icon-box">
                  <Component />
                </span>
                <h3 className="space-top">{title as string}</h3>
                <p>{description as string}</p>
              </Card>
            );
          })}
        </div>
      </section>
      <section className="section">
        <div className="row between wrap">
          <h2>Start exploring now</h2>
          <small>No account required to browse or read case studies</small>
        </div>
        {result.status === "loading" && (
          <AsyncState kind="loading" title="Loading featured topics" />
        )}
        {result.status === "error" && (
          <AsyncState
            kind="error"
            title="Catalog unavailable"
            detail={result.message}
            retry={retry}
          />
        )}
        {result.status === "ready" && !latest && (
          <AsyncState title="No topics have been published yet" />
        )}
        {result.status === "ready" && (
          <div className="grid two landing-feature-grid">
            {featuredCourse && (
              <Card className="landing-feature-card">
                <small>
                  Featured course ·{" "}
                  {
                    published.filter(
                      (topic) => topic.courseId === featuredCourse.id,
                    ).length
                  }{" "}
                  topics
                </small>
                <h2>{featuredCourse.title}</h2>
                <p>{featuredCourse.description}</p>
                <LinkButton
                  to={`/courses/${featuredCourse.id}`}
                  variant="secondary"
                >
                  Explore {featuredCourse.title} <ArrowRight size={16} />
                </LinkButton>
              </Card>
            )}
            {latest && (
              <Card className="landing-feature-card">
                <small>
                  Latest published ·{" "}
                  {formatDate(latest.updated)}
                </small>
                <h2>{latest.title}</h2>
                <p>{latest.summary}</p>
                <LinkButton to={`/topics/${latest.id}`}>
                  Open topic workspace <ArrowRight size={16} />
                </LinkButton>
              </Card>
            )}
          </div>
        )}
      </section>
    </>
  );
}
export function Library() { return <CourseCatalog enrolledOnly />; }
export function Explore() { return <CourseCatalog enrolledOnly={false} />; }
function CourseCatalog({ enrolledOnly }: { enrolledOnly: boolean }) {
  const { result, retry } = useCatalog();
  const [search, setSearch] = useState("");
  const [enrolled, setEnrolled] = useState<string[] | null>(null);
  const [enrollmentError, setEnrollmentError] = useState("");
  useEffect(() => {
    if (!enrolledOnly) return;
    let active = true;
    void enrollmentAdapter.list().then(ids => { if (active) setEnrolled(ids); })
      .catch(error => { if (active) setEnrollmentError(error instanceof Error ? error.message : "Could not load enrollments."); });
    return () => { active = false; };
  }, [enrolledOnly]);
  if (result.status === "loading")
    return <AsyncState kind="loading" title={enrolledOnly ? "Loading My Library" : "Loading courses to explore"} />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Course catalog unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const catalog = result.data;
  const list = result.data.topics
    .filter(
      (t) =>
        t.status === "published" &&
        `${t.title} ${t.summary}`.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => b.updated.localeCompare(a.updated));
  const clear = () => setSearch("");
  const published = result.data.courses.filter((c) => c.status === "published" &&
    (!enrolledOnly || enrolled?.includes(c.id)) &&
    `${c.title} ${c.description}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <PageTitle
        title={enrolledOnly ? "My Library" : "Explore courses"}
        detail={enrolledOnly ? "Your enrolled courses and learning progress." : "Browse published courses and enroll when you are ready."}
      >
        <div className={`library-search${enrolledOnly ? "" : " explore-search"}`}>
          <div className="search">
            <Search size={18} />
            <input
              aria-label="Search courses"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search courses…"
            />
          </div>
          {enrolledOnly && <LinkButton to="/explore">Explore courses <ArrowRight size={16} /></LinkButton>}
        </div>
      </PageTitle>
      {enrollmentError && <p role="alert" className="notice notice-error">{enrollmentError}</p>}
      {enrolledOnly && enrolled === null && !enrollmentError && <AsyncState kind="loading" title="Loading enrollments" />}
      <section className="section">
        <h2>Courses</h2>
        <small>{published.length} courses</small>
        <div className="grid three course-grid">
          {published
            .map((c) => (
              <Card key={c.id} className="course-card">
                <small>
                  {c.modules.length} modules ·{" "}
                  {
                    catalog.topics.filter(
                      (t) => t.courseId === c.id && t.status === "published",
                    ).length
                  }{" "}
                  published topics
                </small>
                <h3>{c.title}</h3>
                <p>{c.description}</p>
                <Link className="text-link row" to={`/courses/${c.id}`}>
                  {enrolledOnly ? "Continue course" : "View course"} <ArrowRight size={16} />
                </Link>
              </Card>
            ))}
          {enrolledOnly && enrolled?.length === 0 && <AsyncState title="No enrolled courses yet" detail="Explore the catalog and enroll in a course to see it here." />}
          {enrolledOnly && !published.length && !!enrolled?.length && <AsyncState title="No matching enrolled courses" detail="Try another search or explore more courses." />}
        </div>
      </section>
      {!enrolledOnly && <section className="section">
        <div className="row between">
          <h2>Published topics</h2>
          <small>Sorted by newest published</small>
        </div>
        {list.length ? (
          <Card className="list-card">
            {list.map((t) => (
              <TopicCard
                key={t.id}
                topic={t}
                context={`${catalog.courses.find((c) => c.id === t.courseId)?.title} › ${catalog.courses.find((c) => c.id === t.courseId)?.modules.find((m) => m.id === t.moduleId)?.title}`}
              />
            ))}
          </Card>
        ) : (
          <AsyncState
            title="No matching published topics"
            detail="Try a different search query."
            retry={clear}
          />
        )}
      </section>}
    </>
  );
}
export function CourseOverview() {
  const { courseId } = useParams();
  const { state } = useMock();
  const { result, retry } = useCatalog();
  const [closed, setClosed] = useState<string[]>([]);
  const [enrolled, setEnrolled] = useState(false);
  const [enrollmentsReady, setEnrollmentsReady] = useState(false);
  const [confirmEnroll, setConfirmEnroll] = useState(false);
  const [confirmUnenroll, setConfirmUnenroll] = useState(false);
  const [typedCourseName, setTypedCourseName] = useState("");
  const [deleteCourseData, setDeleteCourseData] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollmentError, setEnrollmentError] = useState("");
  const userId = state.user?.email;
  useEffect(() => {
    let active = true;
    if (!userId) { setEnrolled(false); setEnrollmentsReady(true); return () => { active = false; }; }
    setEnrollmentsReady(false);
    void enrollmentAdapter.list().then(items => {
      if (active) { setEnrolled(items.includes(courseId ?? "")); setEnrollmentsReady(true); }
    }, error => {
      if (active) { setEnrollmentError(error instanceof Error ? error.message : "Could not check enrollment."); setEnrollmentsReady(true); }
    });
    return () => { active = false; };
  }, [courseId, userId]);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading course" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Course unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const course = result.data.courses.find(
    (c) => c.id === courseId && c.status === "published",
  );
  if (!course)
    return (
      <AsyncState
        title="Course unavailable"
        detail="This course may have been archived."
      />
    );
  const list = result.data.topics.filter(
    (t) => t.courseId === course.id && t.status === "published",
  );
  const resume = visibleAttempts(state).find(
    (a) => !a.completed && list.some((t) => t.id === a.topicId),
  );
  const name = list.find((t) => t.id === resume?.topicId)?.title;
  const enroll = async () => {
    setEnrolling(true);
    setEnrollmentError("");
    try { await enrollmentAdapter.enroll(course.id); setEnrolled(true); setConfirmEnroll(false); }
    catch (error) { setEnrollmentError(error instanceof Error ? error.message : "Could not enroll in this course."); }
    finally { setEnrolling(false); }
  };
  const unenroll = async () => {
    setEnrolling(true);
    setEnrollmentError("");
    try {
      await enrollmentAdapter.unenroll(course.id, deleteCourseData);
      setEnrolled(false);
      setConfirmUnenroll(false);
      setTypedCourseName("");
      setDeleteCourseData(true);
    } catch (error) {
      setEnrollmentError(error instanceof Error ? error.message : "Could not unenroll from this course.");
    } finally { setEnrolling(false); }
  };
  return (
    <>
      <Link to="/explore" className="text-link">
        ← Back to Explore
      </Link>
      <PageTitle title={course.title} detail={course.description} />
      {!state.user && <Card className="course-enrollment"><div><strong>Ready to enroll?</strong>
        <p className="muted">Sign in to add this course to My Library and unlock its activities.</p></div>
        <LinkButton to={`/auth/sign-in?next=${encodeURIComponent(`/courses/${course.id}`)}`}>Sign in to enroll</LinkButton>
      </Card>}
      {state.user?.role === "student" && <Card className={`course-enrollment ${enrolled ? "is-enrolled" : ""}`}>
        <div><strong>{enrolled ? "You’re enrolled" : "Start learning in this course"}</strong>
          <p className="muted">{enrolled ? "Your activities are unlocked and this course appears in your progress." : "Enroll to unlock quizzes, debugging challenges, and course progress tracking."}</p></div>
        {enrollmentsReady && (enrolled
          ? <div className="course-enrollment-actions"><span className="course-enrolled-label"><CheckCircle2 size={16} /> Enrolled</span>
              <Button variant="danger" onClick={() => setConfirmUnenroll(true)}>Unenroll</Button></div>
          : <Button onClick={() => setConfirmEnroll(true)}>Enroll in course</Button>)}
        {enrollmentError && <p className="notice notice-error" role="alert">{enrollmentError}</p>}
      </Card>}
      <small>
        {course.modules.length} modules · {list.length} published topics
      </small>
      {enrolled && resume && (
        <Card className="hero-card">
          <small>Resume last incomplete activity</small>
          <h2>{name} — MCQ test</h2>
          <ProgressStrip
            value={Object.keys(resume.answers).length}
            total={resume.questionIds.length}
            label="Questions answered"
          />
          <div className="row wrap">
            <LinkButton
              to={`/topics/${resume.topicId}/quiz/run/${resume.id}`}
              variant="secondary"
            >
              Resume quiz <ArrowRight size={16} />
            </LinkButton>
            <Link to={`/topics/${resume.topicId}`}>Open topic hub</Link>
          </div>
        </Card>
      )}
      <section className="section">
        <div className="row between wrap">
          <h2>Course modules</h2>
          <div className="row">
            <Button variant="ghost" onClick={() => setClosed([])}>
              Expand all
            </Button>
            <Button
              variant="ghost"
              onClick={() => setClosed(course.modules.map((m) => m.id))}
            >
              Collapse all
            </Button>
          </div>
        </div>
        {course.modules.map((m, i) => (
          <Card key={m.id} className="module-card">
            <button
              className="module-toggle"
              onClick={() =>
                setClosed((items) =>
                  items.includes(m.id)
                    ? items.filter((x) => x !== m.id)
                    : [...items, m.id],
                )
              }
              aria-expanded={!closed.includes(m.id)}
            >
              <span>
                <small>
                  Module {i + 1} ·{" "}
                  {list.filter((t) => t.moduleId === m.id).length} published
                  topics
                </small>
                <h3>{m.title}</h3>
              </span>
              <ChevronDown className={closed.includes(m.id) ? "closed" : ""} />
            </button>
            {!closed.includes(m.id) &&
              list
                .filter((t) => t.moduleId === m.id)
                .sort((a, b) => a.order - b.order)
                .map((t) => (
                  <TopicCard
                    key={t.id}
                    topic={t}
                    context={`Prerequisites: ${t.prerequisites}`}
                    status={
                      resume?.topicId === t.id ? "In progress" : undefined
                    }
                  />
                ))}
          </Card>
        ))}
      </section>
      {confirmEnroll && <Dialog title={`Enroll in ${course.title}?`} onClose={() => { if (!enrolling) setConfirmEnroll(false); }}>
        <p>This will add the course to your learning progress and unlock its learning activities.</p>
        {enrollmentError && <p role="alert" className="notice notice-error">{enrollmentError}</p>}
        <div className="row wrap"><Button variant="secondary" disabled={enrolling} onClick={() => setConfirmEnroll(false)}>Cancel</Button>
          <Button disabled={enrolling} onClick={() => void enroll()}>{enrolling ? "Enrolling…" : "Confirm enrollment"}</Button></div>
      </Dialog>}
      {confirmUnenroll && <Dialog title={`Unenroll from ${course.title}?`} onClose={() => { if (!enrolling) { setConfirmUnenroll(false); setTypedCourseName(""); setDeleteCourseData(true); } }}>
        <p>You’ll lose access to this course’s activities and it will no longer appear in Progress. Choose whether to permanently delete your saved activity data.</p>
        <label className="row start-new-delete-option">
          <input type="checkbox" checked={deleteCourseData} onChange={event => setDeleteCourseData(event.target.checked)} />
          <span><strong>Delete my course activity data</strong><br /><small>Permanently removes your quiz attempts and answers, debugging drafts and submissions, and progress for this course. This cannot be undone.</small></span>
        </label>
        <label className="field unenroll-confirm-field">
          <span>{`Type “${course.title}” to confirm`}</span>
          <input autoComplete="off" value={typedCourseName} onChange={event => setTypedCourseName(event.target.value)} />
        </label>
        {enrollmentError && <p role="alert" className="notice notice-error">{enrollmentError}</p>}
        <div className="row wrap unenroll-confirm-actions"><Button variant="secondary" disabled={enrolling} onClick={() => { setConfirmUnenroll(false); setTypedCourseName(""); setDeleteCourseData(true); }}>Cancel</Button>
          <Button variant="danger" disabled={enrolling || typedCourseName.trim() !== course.title} onClick={() => void unenroll()}>
            {enrolling ? "Unenrolling…" : "Confirm unenrollment"}
          </Button></div>
      </Dialog>}
    </>
  );
}
export function useTopic(includeHidden = false) {
  const { topicId, topicSlug, courseSlug } = useParams();
  const { state } = useMock();
  return state.topics.find(
    (t) =>
      (t.id === topicId ||
        (!!topicSlug && (t.id === topicSlug || t.slug === topicSlug))) &&
      (!courseSlug || t.courseId === courseSlug) &&
      (includeHidden || t.status === "published"),
  );
}
export function TopicWorkspace() {
  const { topicId } = useParams();
  const { result, retry } = useCatalog();
  const { state, notify } = useMock();
  const [lecture, setLecture] = useState(false);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading the topic workspace" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Topic unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const topic = findCatalogTopic(
    result.data.topics.filter((topic) => topic.status === "published"),
    topicId,
  );
  if (!topic)
    return (
      <AsyncState
        title="Topic unavailable"
        detail="Return to the library to find published topics."
      />
    );
  const attempts = visibleAttempts(state).filter((a) => a.topicId === topic.id);
  const active = attempts.find((a) => !a.completed);
  const completed = !!state.user && attempts.some((a) => a.completed);
  const debugCount = state.user
    ? (state.live[topic.id]?.challenges ?? []).filter(
        (c) =>
          state.debug[topic.id]?.[c.id]?.submitted &&
          state.debug[topic.id]?.[c.id]?.passed === c.tests.length,
      ).length
    : 0;
  const read = !!state.user && state.read.includes(topic.id);
  const course = result.data.courses.find((c) => c.id === topic.courseId);
  const available =
    Number(!!topic.quizCount) +
    Number(!!topic.debugCount) +
    Number(!!topic.caseMinutes);
  return (
    <>
      <div className="breadcrumbs">
        <Link to="/library">Library</Link> /{" "}
        <Link to={`/courses/${topic.courseId}`}>{course?.title}</Link> /{" "}
        {course?.modules.find((m) => m.id === topic.moduleId)?.title}
      </div>
      <PageTitle title={topic.title} detail={topic.summary} />
      <div className="row wrap">
        <Button
          onClick={() =>
            topic.lectureUrl
              ? window.open(topic.lectureUrl, "_blank", "noopener,noreferrer")
              : setLecture(!lecture)
          }
        >
          <Play size={17} /> Watch lecture ({topic.duration} min)
        </Button>
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(location.href);
              notify("Topic link copied.");
            } catch {
              notify("Could not copy the link.", true);
            }
          }}
        >
          <Copy size={17} /> Copy link
        </Button>
      </div>
      {lecture && (
        <Card>
          <h2>Lecture notes</h2>
          <p>{topic.summary}</p>
          <ul>
            {topic.objectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
          <small>
            Video link is available when the instructor publishes one.
          </small>
        </Card>
      )}
      {!isSupabaseConfigured && (
        <Card>
          <ProgressStrip
            value={
              Number(completed) +
              Number(!!topic.debugCount && debugCount === topic.debugCount) +
              Number(read)
            }
            total={available}
            label="Learning activities completed"
          />
          <small>
            Prerequisites: {topic.prerequisites} · Source updated{" "}
            {topic.updated}
          </small>
        </Card>
      )}
      {isSupabaseConfigured && (
        <Card>
          <small>
            Prerequisites: {topic.prerequisites} · Release {topic.version} ·
            Updated {formatDate(topic.updated)}
          </small>
        </Card>
      )}
      <section className="section">
        <LessonPanel
          lesson={topic.lesson ?? null}
          objectives={topic.objectives}
        />
      </section>
      <section className="section">
        <div className="row between wrap">
          <h2>Learning activities</h2>
          <small>Complete in any order</small>
        </div>
        <EnrolledActivityAccess courseSlug={topic.courseId}>
        <div className="grid three">
          <ActivityCard
            icon={<ClipboardList />}
            title="Give MCQ test"
            status={
              !topic.quizCount
                ? "Coming soon"
                : isSupabaseConfigured
                  ? "Published"
                  : completed
                    ? "Completed"
                    : active
                      ? "In progress"
                      : "Not started"
            }
            description="Test conceptual understanding and apply your reasoning to edge cases."
            metadata={
              topic.quizCount
                ? `${topic.quizCount} questions · Guest sample available`
                : "MCQ assessment"
            }
            action={
              topic.quizCount ? (
                <LinkButton
                  to={
                    isSupabaseConfigured
                      ? `/learn/${topic.courseId}/${topic.slug ?? topic.id}/quiz`
                      : `/topics/${topic.id}/quiz`
                  }
                >
                  {isSupabaseConfigured
                    ? "View assessment"
                    : active
                      ? "Resume test"
                      : "Start assessment"}{" "}
                  <ArrowRight size={16} />
                </LinkButton>
              ) : (
                <StatusUnavailable />
              )
            }
          >
            {active && (
              <ProgressStrip
                value={Object.keys(active.answers).length}
                total={active.questionIds.length}
                label="Answered"
              />
            )}
          </ActivityCard>
          <ActivityCard
            icon={<Code2 />}
            title="Fix errors"
            status={
              !topic.debugCount
                ? "Coming soon"
                : isSupabaseConfigured
                  ? "Published"
                  : debugCount
                    ? "In progress"
                    : "Not started"
            }
            description="Diagnose and repair broken implementations, probability traps, and numerical instability."
            metadata={
              topic.debugCount
                ? `${topic.debugCount} challenges · Python · Sign-in required`
                : "Python debugging"
            }
            action={
              topic.debugCount ? (
                <LinkButton
                  to={
                    isSupabaseConfigured
                      ? `/learn/${topic.courseId}/${topic.slug ?? topic.id}/debug`
                      : `/topics/${topic.id}/debug`
                  }
                  variant="secondary"
                >
                  {isSupabaseConfigured
                    ? "View debugging lab"
                    : "Start debugging"}{" "}
                  <ArrowRight size={16} />
                </LinkButton>
              ) : (
                <StatusUnavailable />
              )
            }
          >
            {!isSupabaseConfigured && topic.debugCount > 0 && (
              <code>log_prob += math.log(count + alpha)</code>
            )}
          </ActivityCard>
          <ActivityCard
            icon={<BookOpen />}
            title="Real-life use"
            status={
              !topic.caseMinutes
                ? "Coming soon"
                : isSupabaseConfigured
                  ? "Published"
                  : read
                    ? "Completed"
                    : "Not started"
            }
            description="Examine how algorithms behave under real-world production constraints."
            metadata={
              topic.caseMinutes
                ? `Case study · ${topic.caseMinutes} min · Publicly accessible`
                : "Case study"
            }
            action={
              topic.caseMinutes ? (
                <LinkButton
                  to={
                    isSupabaseConfigured
                      ? `/learn/${topic.courseId}/${topic.slug ?? topic.id}/industry`
                      : `/topics/${topic.id}/case`
                  }
                  variant="secondary"
                >
                  {read ? "Review" : "Read"} case study{" "}
                  <ExternalLink size={16} />
                </LinkButton>
              ) : (
                <StatusUnavailable />
              )
            }
          />
        </div>
        </EnrolledActivityAccess>
      </section>
    </>
  );
}
function StatusUnavailable() {
  return <small>Coming soon</small>;
}
function EnrolledActivityAccess({ courseSlug, children }: { courseSlug: string; children: React.ReactNode }) {
  const { state } = useMock();
  const [status, setStatus] = useState<"loading" | "enrolled" | "not-enrolled" | "error">(
    state.user?.role === "student" ? "loading" : "enrolled",
  );
  useEffect(() => {
    let active = true;
    if (state.user?.role !== "student") { setStatus("enrolled"); return () => { active = false; }; }
    void enrollmentAdapter.list().then(items => { if (active) setStatus(items.includes(courseSlug) ? "enrolled" : "not-enrolled"); },
      () => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [courseSlug, state.user?.email, state.user?.role]);
  if (status === "loading") return <AsyncState kind="loading" title="Checking course enrollment" />;
  if (status === "enrolled") return <>{children}</>;
  return <Card className="course-enrollment-required">
    <strong>{status === "error" ? "Enrollment status unavailable" : "Enroll to unlock course activities"}</strong>
    <p className="muted">{status === "error" ? "Refresh the page and try again." : "Quizzes and other course activities are available after you enroll."}</p>
    <LinkButton to={`/courses/${courseSlug}`}>Open course to enroll <ArrowRight size={16} /></LinkButton>
  </Card>;
}
export function topicContext(topic: Topic, courseTitle?: string) {
  return `${courseTitle ?? "Course"} › ${topic.title}`;
}
