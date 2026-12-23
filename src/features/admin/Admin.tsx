import { useState, type FormEvent } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router-dom";
import {
  Archive,
  ArrowRight,
  Download,
  FileUp,
  Plus,
  Search,
  CheckCircle2,
} from "lucide-react";
import { useMock } from "../../app/MockStateContext";
import {
  AsyncState,
  Button,
  Card,
  Confirm,
  Dialog,
  FormField,
  LinkButton,
  PageTitle,
  ProgressStrip,
  StatusBadge,
  formatDate,
} from "../../components/ui";
import { emptyCase } from "../../mocks/fixtures";
import {
  debuggingTemplate,
  debugHeaders,
  encodeCsv,
  mcqHeaders,
  mcqTemplate,
  normalizeCsvHeader,
  parseCsv,
  stageCsv,
  type StagedRow,
} from "../../mocks/csv";
import { attemptQuestions, downloadFile, isCorrect } from "../../services/api";
import type { CaseStudy, Course, Draft, Module, Topic } from "../../types";
import { CaseArticle, mockArticleContent } from "../industry/CaseArticle";
import {
  activityLabels,
  publishActivities,
  safeHttpUrl,
  type PublishActivity,
} from "../../services/api/industryAdapter";

const slug = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const date = () => new Date().toISOString().slice(0, 10);
const createTopic = (
  id: string,
  title: string,
  courseId: string,
  moduleId: string,
): Topic => ({
  id,
  title,
  courseId,
  moduleId,
  summary: "",
  objectives: [],
  lectureUrl: "",
  duration: 20,
  order: 1,
  prerequisites: "",
  language: "Python 3.11",
  updated: date(),
  status: "draft",
  version: "v0.1",
  quizCount: 0,
  debugCount: 0,
  caseMinutes: 0,
});
export function TopicManager() {
  const { state, commit, busy } = useMock();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [course, setCourse] = useState("");
  const [status, setStatus] = useState("");
  const [archive, setArchive] = useState<Topic | null>(null);
  const [newTopic, setNewTopic] = useState(false);
  const [title, setTitle] = useState("");
  const [selectedCourse, setSelectedCourse] = useState(
    state.courses[0]?.id ?? "",
  );
  const courses = state.courses.filter((c) => c.status !== "archived");
  const list = state.topics.filter(
    (t) =>
      (!course || t.courseId === course) &&
      (!status ||
        (status === "changes"
          ? t.status === "published" &&
            t.version !== state.drafts[t.id]?.topic.version
          : t.status === status)) &&
      t.title.toLowerCase().includes(search.toLowerCase()),
  );
  const create = async (e: FormEvent) => {
    e.preventDefault();
    const id = slug(title);
    if (!id || state.topics.some((t) => t.id === id)) return;
    const topic = createTopic(
      id,
      title.trim(),
      selectedCourse,
      courses.find((c) => c.id === selectedCourse)?.modules[0]?.id ?? "",
    );
    if (
      await commit(
        (s) => ({
          ...s,
          topics: [...s.topics, topic],
          drafts: {
            ...s.drafts,
            [id]: {
              topic,
              questions: [],
              challenges: [],
              caseStudy: emptyCase,
            },
          },
        }),
        "Draft topic created.",
      )
    )
      navigate(`/admin/topics/${id}/details`);
  };
  return (
    <>
      <PageTitle
        title="Topic manager"
        detail="Audit draft and live versions across courses. Publishing requires passing validation inside the topic editor."
      >
        <Button onClick={() => setNewTopic(true)}>
          <Plus size={17} /> New topic
        </Button>
      </PageTitle>
      <Card className="filters">
        <FormField label="Search topics">
          <div className="search">
            <Search size={18} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search topics…"
            />
          </div>
        </FormField>
        <FormField label="Course">
          <select value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="">All courses</option>
            {courses.map((c) => (
              <option value={c.id} key={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Status">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="changes">Has unpublished draft</option>
            {["published", "draft", "archived"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </FormField>
      </Card>
      <Card className="table-card topic-table">
        <table>
          <thead>
            <tr>
              {[
                "Topic & versions",
                "Module",
                "Updated",
                "Topic state",
                "MCQ",
                "Debug",
                "Case",
                "Actions",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((t) => {
              const draft = state.drafts[t.id];
              return (
                <tr key={t.id}>
                  <td data-label="Topic">
                    <strong>{t.title}</strong>
                    <br />
                    <small>
                      {state.live[t.id]
                        ? `Live ${t.version}`
                        : "No live version"}{" "}
                      · Draft {draft?.topic.version}
                    </small>
                  </td>
                  <td data-label="Module">
                    {courses
                      .find((c) => c.id === t.courseId)
                      ?.modules.find((m) => m.id === t.moduleId)?.title ?? "—"}
                  </td>
                  <td data-label="Updated">{formatDate(t.updated)}</td>
                  <td data-label="State">
                    <StatusBadge
                      status={
                        t.status === "published" &&
                        t.version !== draft?.topic.version
                          ? "Draft changes"
                          : t.status
                      }
                    />
                  </td>
                  <td data-label="MCQ">{draft?.questions.length ?? 0}</td>
                  <td data-label="Debug">{draft?.challenges.length ?? 0}</td>
                  <td data-label="Case">{draft?.caseStudy.title ? "Ready" : "Missing"}</td>
                  <td data-label="Actions">
                    <div className="row wrap">
                      <Link
                        className="text-link"
                        to={`/admin/topics/${t.id}/details`}
                      >
                        Edit
                      </Link>
                      <Link
                        className="text-link"
                        to={`/admin/topics/${t.id}/publish`}
                      >
                        Preview
                      </Link>
                      {t.status !== "archived" && (
                        <Button
                          variant="ghost"
                          onClick={() => setArchive(t)}
                          aria-label={`Archive ${t.title}`}
                        >
                          <Archive size={16} />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!list.length && (
          <p className="padded muted">
            No matching topics. Clear search or filters.
          </p>
        )}
      </Card>
      {archive && (
        <Confirm
          title="Archive topic?"
          message="Archiving removes this topic from the student library. Existing attempt records and review history are retained."
          action="Confirm archive"
          onClose={() => setArchive(null)}
          onConfirm={async () => {
            if (
              await commit(
                (s) => ({
                  ...s,
                  topics: s.topics.map((t) =>
                    t.id === archive.id ? { ...t, status: "archived" } : t,
                  ),
                }),
                "Topic archived.",
              )
            )
              setArchive(null);
          }}
        />
      )}
      {newTopic && (
        <Dialog title="New topic" onClose={() => setNewTopic(false)}>
          <form className="stack" onSubmit={(e) => void create(e)}>
            <FormField label="Topic title">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </FormField>
            <FormField label="Course">
              <select
                value={selectedCourse}
                onChange={(e) => setSelectedCourse(e.target.value)}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </FormField>
            {state.topics.some((t) => t.id === slug(title)) && (
              <p className="error">A topic with this slug already exists.</p>
            )}
            <Button
              disabled={
                busy ||
                !slug(title) ||
                state.topics.some((t) => t.id === slug(title))
              }
            >
              Create draft
            </Button>
          </form>
        </Dialog>
      )}
    </>
  );
}
export function Structure() {
  const { state, commit, busy } = useMock();
  const [selected, setSelected] = useState(state.courses[0]?.id ?? "");
  const [editing, setEditing] = useState<{
    kind: "course" | "module";
    id: string;
    title: string;
    description: string;
  } | null>(null);
  const [archive, setArchive] = useState<{
    kind: "course" | "module";
    id: string;
  } | null>(null);
  const course = state.courses.find((c) => c.id === selected);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const id = editing.id || slug(editing.title);
    if (!id) return;
    const item = {
      id,
      title: editing.title.trim(),
      description: editing.description,
    };
    if (editing.kind === "course") {
      const newCourse: Course = { ...item, modules: [], status: "draft" };
      if (
        await commit(
          (s) => ({
            ...s,
            courses: editing.id
              ? s.courses.map((c) => (c.id === id ? { ...c, ...item } : c))
              : [...s.courses, newCourse],
          }),
          "Course saved.",
        )
      ) {
        setSelected(id);
        setEditing(null);
      }
    } else if (
      await commit(
        (s) => ({
          ...s,
          courses: s.courses.map((c) =>
            c.id === selected
              ? {
                  ...c,
                  modules: editing.id
                    ? c.modules.map((m) => (m.id === id ? item : m))
                    : [...c.modules, item],
                }
              : c,
          ),
        }),
        "Module saved.",
      )
    )
      setEditing(null);
  };
  const reorder = (index: number, direction: number) => {
    if (!course) return;
    const modules = [...course.modules];
    const next = index + direction;
    [modules[index], modules[next]] = [modules[next], modules[index]];
    void commit(
      (s) => ({
        ...s,
        courses: s.courses.map((c) =>
          c.id === selected ? { ...c, modules } : c,
        ),
      }),
      "Module order updated.",
    );
  };
  return (
    <>
      <PageTitle title="Course & module structure">
        <Button
          onClick={() =>
            setEditing({ kind: "course", id: "", title: "", description: "" })
          }
        >
          <Plus size={16} /> New course
        </Button>
      </PageTitle>
      <div className="grid dashboard-grid">
        <Card>
          <h2>Courses</h2>
          {state.courses.map((c) => (
            <button
              key={c.id}
              className={`course-select ${selected === c.id ? "selected" : ""}`}
              onClick={() => setSelected(c.id)}
            >
              <strong>{c.title}</strong>
              <StatusBadge status={c.status} />
              <small>{c.modules.length} modules</small>
            </button>
          ))}
        </Card>
        {course && (
          <Card>
            <div className="row between wrap">
              <h2>{course.title}</h2>
              <StatusBadge status={course.status} />
            </div>
            <p>{course.description}</p>
            <div className="row wrap">
              <Button
                variant="secondary"
                onClick={() => setEditing({ kind: "course", ...course })}
              >
                Edit course
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  void commit(
                    (s) => ({
                      ...s,
                      courses: s.courses.map((c) =>
                        c.id === selected ? { ...c, status: "published" } : c,
                      ),
                    }),
                    "Course published.",
                  )
                }
              >
                Publish
              </Button>
              <Button
                variant="ghost"
                onClick={() => setArchive({ kind: "course", id: course.id })}
              >
                Archive
              </Button>
            </div>
            <div className="section">
              <div className="row between">
                <h3>Modules (ordered)</h3>
                <Button
                  variant="secondary"
                  onClick={() =>
                    setEditing({
                      kind: "module",
                      id: "",
                      title: "",
                      description: "",
                    })
                  }
                >
                  <Plus size={15} /> Add module
                </Button>
              </div>
              {course.modules.map((m: Module, i) => (
                <div className="list-row wrap" key={m.id}>
                  <span>
                    <strong>
                      {i + 1}. {m.title}
                    </strong>
                    <br />
                    <small>
                      {
                        state.topics.filter(
                          (t) =>
                            t.courseId === course.id && t.moduleId === m.id,
                        ).length
                      }{" "}
                      topics
                    </small>
                  </span>
                  <div className="row wrap">
                    <Button
                      variant="ghost"
                      aria-label="Move module up"
                      disabled={i === 0 || busy}
                      onClick={() => reorder(i, -1)}
                    >
                      ↑
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label="Move module down"
                      disabled={i === course.modules.length - 1 || busy}
                      onClick={() => reorder(i, 1)}
                    >
                      ↓
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => setEditing({ kind: "module", ...m })}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => setArchive({ kind: "module", id: m.id })}
                    >
                      Archive
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
      {editing && (
        <Dialog
          title={`${editing.id ? "Edit" : "New"} ${editing.kind}`}
          onClose={() => setEditing(null)}
        >
          <form className="stack" onSubmit={(e) => void save(e)}>
            <FormField label="Title">
              <input
                required
                value={editing.title}
                onChange={(e) =>
                  setEditing({ ...editing, title: e.target.value })
                }
              />
            </FormField>
            <FormField label="URL slug">
              <input readOnly value={editing.id || slug(editing.title)} />
            </FormField>
            <FormField label="Description">
              <textarea
                rows={4}
                value={editing.description}
                onChange={(e) =>
                  setEditing({ ...editing, description: e.target.value })
                }
              />
            </FormField>
            <Button
              disabled={
                busy ||
                !slug(editing.title) ||
                (!editing.id &&
                  (editing.kind === "course"
                    ? state.courses.some((c) => c.id === slug(editing.title))
                    : course?.modules.some(
                        (m) => m.id === slug(editing.title),
                      )))
              }
            >
              Save changes
            </Button>
          </form>
        </Dialog>
      )}
      {archive && (
        <Confirm
          title="Archive warning"
          message="Associated topics will be archived and hidden from the student library."
          action="Confirm archive"
          onClose={() => setArchive(null)}
          onConfirm={async () => {
            if (
              await commit(
                (s) => ({
                  ...s,
                  courses: s.courses.map((c) =>
                    archive.kind === "course" && c.id === archive.id
                      ? { ...c, status: "archived" }
                      : archive.kind === "module" && c.id === selected
                        ? {
                            ...c,
                            modules: c.modules.filter(
                              (m) => m.id !== archive.id,
                            ),
                          }
                        : c,
                  ),
                  topics: s.topics.map((t) =>
                    (archive.kind === "course" && t.courseId === archive.id) ||
                    (archive.kind === "module" &&
                      t.courseId === selected &&
                      t.moduleId === archive.id)
                      ? { ...t, status: "archived" }
                      : t,
                  ),
                }),
                "Archived.",
              )
            )
              setArchive(null);
          }}
        />
      )}
    </>
  );
}
function useDraft() {
  const { topicId } = useParams();
  const { state, commit } = useMock();
  const draft = topicId ? state.drafts[topicId] : undefined;
  const save = (next: Draft, message = "Draft saved.") =>
    commit((s) => {
      const current = s.live[next.topic.id]?.topic.version;
      const [major, minor] = (current ?? "v0.0")
        .replace(/^v/, "")
        .split(".")
        .map(Number);
      const existingVersion =
        s.drafts[next.topic.id]?.topic.version ?? next.topic.version;
      const version =
        current && current === existingVersion
          ? `v${major}.${(minor || 0) + 1}`
          : existingVersion;
      return {
        ...s,
        drafts: {
          ...s.drafts,
          [next.topic.id]: {
            ...next,
            topic: { ...next.topic, version, updated: date() },
          },
        },
      };
    }, message);
  return { draft, save };
}
function EditorHeader({
  draft,
  children,
}: {
  draft: Draft;
  children?: React.ReactNode;
}) {
  const { state } = useMock();
  const isLive = state.topics.some(
    (topic) =>
      topic.id === draft.topic.id &&
      topic.status === "published" &&
      topic.version === draft.topic.version,
  );
  const links = [
    ["details", "Details"],
    ["mcqs", "MCQs"],
    ["debug", "Debugging"],
    ["industry", "Industry"],
    ["publish", "Review"],
  ];
  return (
    <>
      <div className="breadcrumbs">
        <Link to="/admin/topics">Topics</Link> / {draft.topic.title}
      </div>
      <PageTitle
        title={draft.topic.title}
        detail={
          isLive
            ? `Release ${draft.topic.version} is live. Save changes to create a new draft version.`
            : `Editing draft ${draft.topic.version} · Live content remains available until a new release is published.`
        }
      >
        <StatusBadge
          status={`${isLive ? "Live" : "Draft"} ${draft.topic.version}`}
        />
        {children}
      </PageTitle>
      <nav className="editor-tabs" aria-label="Topic editor steps">
        {links.map(([id, label], index) => (
          <NavLink key={id} to={`/admin/topics/${draft.topic.id}/${id}`}>
            <span>{index + 1}</span>
            {label}
          </NavLink>
        ))}
      </nav>
    </>
  );
}
export function TopicDetails() {
  const { draft, save } = useDraft();
  const { state, busy } = useMock();
  const navigate = useNavigate();
  const [form, setForm] = useState<Topic | undefined>(draft?.topic);
  if (!draft || !form) return <AsyncState title="Draft not found" />;
  const patch = (change: Partial<Topic>) => setForm({ ...form, ...change });
  const submit = async (next: boolean) => {
    if ((await save({ ...draft, topic: { ...form, updated: date() } })) && next)
      navigate(`/admin/topics/${form.id}/mcqs`);
  };
  return (
    <>
      <EditorHeader draft={draft}>
        <LinkButton variant="secondary" to={`/admin/topics/${form.id}/publish`}>
          Preview draft
        </LinkButton>
      </EditorHeader>
      <div className="grid detail-grid">
        <Card>
          <h2>Lecture details</h2>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(false);
            }}
          >
            <div className="grid two">
              <FormField label="Course">
                <select
                  value={form.courseId}
                  onChange={(e) =>
                    patch({
                      courseId: e.target.value,
                      moduleId:
                        state.courses.find((c) => c.id === e.target.value)
                          ?.modules[0]?.id ?? "",
                    })
                  }
                >
                  {state.courses
                    .filter((c) => c.status !== "archived")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                </select>
              </FormField>
              <FormField label="Module">
                <select
                  required
                  value={form.moduleId}
                  onChange={(e) => patch({ moduleId: e.target.value })}
                >
                  {state.courses
                    .find((c) => c.id === form.courseId)
                    ?.modules.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                </select>
              </FormField>
            </div>
            <FormField label="Topic title">
              <input
                required
                value={form.title}
                onChange={(e) => patch({ title: e.target.value })}
              />
            </FormField>
            <FormField label="URL slug">
              <input readOnly value={form.id} />
            </FormField>
            <FormField label="Summary">
              <textarea
                required
                rows={4}
                value={form.summary}
                onChange={(e) => patch({ summary: e.target.value })}
              />
            </FormField>
            <FormField label="Learning objectives (one per line)">
              <textarea
                rows={5}
                value={form.objectives.join("\n")}
                onChange={(e) =>
                  patch({ objectives: e.target.value.split("\n") })
                }
              />
            </FormField>
            <FormField
              label="YouTube lecture URL"
              hint="Enter a valid HTTPS lecture URL."
            >
              <input
                type="url"
                pattern="https://.*"
                value={form.lectureUrl}
                onChange={(e) => patch({ lectureUrl: e.target.value })}
              />
            </FormField>
            <div className="grid two">
              <FormField label="Duration (min)">
                <input
                  type="number"
                  min={1}
                  required
                  value={form.duration}
                  onChange={(e) => patch({ duration: Number(e.target.value) })}
                />
              </FormField>
              <FormField label="Order in module">
                <input
                  type="number"
                  min={1}
                  required
                  value={form.order}
                  onChange={(e) => patch({ order: Number(e.target.value) })}
                />
              </FormField>
            </div>
            <FormField label="Prerequisites">
              <input
                value={form.prerequisites}
                onChange={(e) => patch({ prerequisites: e.target.value })}
              />
            </FormField>
            <FormField label="Default language">
              <select
                value={form.language}
                onChange={(e) => patch({ language: e.target.value })}
              >
                <option>Python 3.11</option>
                <option>SQL</option>
              </select>
            </FormField>
            <div className="row wrap">
              <Button disabled={busy}>Save draft</Button>
              <Button
                type="button"
                variant="secondary"
                disabled={
                  busy ||
                  !form.title.trim() ||
                  !form.summary.trim() ||
                  !form.moduleId ||
                  form.duration < 1 ||
                  form.order < 1 ||
                  (!!form.lectureUrl && !form.lectureUrl.startsWith("https://"))
                }
                onClick={() => void submit(true)}
              >
                Save & next: MCQs <ArrowRight size={16} />
              </Button>
            </div>
          </form>
        </Card>
        <Card>
          <h2>Draft readiness</h2>
          <small>Last saved {formatDate(draft.topic.updated)}</small>
          <Readiness draft={draft} />
        </Card>
      </div>
    </>
  );
}
function readiness(d: Draft) {
  return [
    [
      "Lecture details",
      !!d.topic.title.trim() &&
        !!d.topic.summary.trim() &&
        d.topic.objectives.some((o) => o.trim()) &&
        !!d.topic.moduleId,
    ],
    ["MCQs", d.questions.length > 0],
    ["Debugging", d.challenges.length > 0],
    [
      "Industry",
      !!d.caseStudy.title &&
        !!d.caseStudy.sector &&
        !!d.caseStudy.summary &&
        !!d.caseStudy.problem &&
        !!d.caseStudy.architecture &&
        !!d.caseStudy.implementation &&
        (!d.caseStudy.image || !!d.caseStudy.alt) &&
        (d.caseStudy.kind === "Illustrative" ||
          d.caseStudy.sources.length > 0) &&
        d.caseStudy.sources.every(
          (source) => !!source.title.trim() && !!safeHttpUrl(source.url),
        ),
    ],
  ] as const;
}
function Readiness({ draft }: { draft: Draft }) {
  return (
    <div className="stack">
      {readiness(draft).map(([label, ready]) => (
        <div className="list-row" key={label}>
          <span>{label}</span>
          <StatusBadge
            status={ready ? "Complete" : "Missing"}
            tone={ready ? "success" : "pending"}
          />
        </div>
      ))}
    </div>
  );
}
export function CsvImporter({ kind }: { kind: "quiz" | "debug" }) {
  const { draft, save } = useDraft();
  const { busy, notify } = useMock();
  const [text, setText] = useState("");
  const [filename, setFilename] = useState("");
  const [rows, setRows] = useState<StagedRow[]>([]);
  const [error, setError] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<"replace" | "append">("replace");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [inspect, setInspect] = useState<StagedRow | null>(null);
  const [clear, setClear] = useState(false);
  if (!draft) return <AsyncState title="Draft not found" />;
  const isQuiz = kind === "quiz";
  const existing = isQuiz ? draft.questions : draft.challenges;
  const template = isQuiz ? mcqTemplate : debuggingTemplate;
  const schema = isQuiz ? mcqHeaders : debugHeaders;
  const stage = (
    value: string,
    name: string,
    columns: Record<string, string> = {},
  ) => {
    setText(value);
    setFilename(name);
    setMapping(columns);
    try {
      setHeaders(parseCsv(value)[0] ?? []);
      const parsed = stageCsv(value, kind, columns);
      setRows(parsed);
      setError(parsed.length ? "" : "CSV contains no data rows.");
    } catch (e) {
      setRows([]);
      setError(e instanceof Error ? e.message : "Invalid CSV");
    }
  };
  const invalid = rows.filter((r) => r.errors.length);
  const commitRows = async () => {
    if (invalid.length || !rows.length) return;
    const merge = <T extends { id: string }>(previous: T[], incoming: T[]) => {
      if (mode === "replace") return incoming;
      const byId = new Map(incoming.map((item) => [item.id, item]));
      const currentIds = new Set(previous.map((item) => item.id));
      return [
        ...previous.map((item) => byId.get(item.id) ?? item),
        ...incoming.filter((item) => !currentIds.has(item.id)),
      ];
    };
    const next = isQuiz
      ? {
          ...draft,
          questions: merge(
            draft.questions,
            rows.flatMap((r) => (r.question ? [r.question] : [])),
          ),
        }
      : {
          ...draft,
          challenges: merge(
            draft.challenges,
            rows.flatMap((r) => (r.challenge ? [r.challenge] : [])),
          ),
        };
    if (await save(next, `Committed ${rows.length} rows to draft.`)) {
      setRows([]);
      setText("");
      setFilename("");
      setHeaders([]);
      setMapping({});
    }
  };
  return (
    <>
      <EditorHeader draft={draft}>
        <Button
          variant="secondary"
          onClick={() => downloadFile(`${kind}-template.csv`, template)}
        >
          <Download size={16} /> Download CSV template
        </Button>
        <Button
          variant="danger"
          disabled={!existing.length}
          onClick={() => setClear(true)}
        >
          Clear draft
        </Button>
      </EditorHeader>
      <PageTitle
        title={`${isQuiz ? "MCQ" : "Debug"} CSV importer`}
        detail={`${existing.length} existing draft ${isQuiz ? "questions" : "challenges"}. Stage and validate a CSV before committing.`}
      />
      <div className="grid two">
        <Card>
          <h3>Upload CSV</h3>
          <label className="upload">
            <FileUp size={28} />
            <span>{filename || "Choose CSV file"}</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file)
                  try {
                    stage(await file.text(), file.name);
                  } catch {
                    notify("Unable to read the file.", true);
                  }
              }}
            />
          </label>
          <Button
            variant="secondary"
            onClick={() => stage(template, "Example CSV")}
          >
            Load example CSV
          </Button>
          <div className="stack space-top">
            {(["replace", "append"] as const).map((m) => (
              <label
                className={`radio-card ${mode === m ? "selected" : ""}`}
                key={m}
              >
                <input
                  type="radio"
                  name="import-mode"
                  checked={mode === m}
                  onChange={() => setMode(m)}
                />
                <span>
                  <strong>
                    {m === "replace" ? "Replace draft" : "Append to draft"}
                  </strong>
                  <br />
                  <small>
                    {m === "replace"
                      ? `Replaces all ${existing.length} draft rows`
                      : "Adds new IDs and updates existing IDs"}
                  </small>
                </span>
              </label>
            ))}
          </div>
          {!!headers.length && (
            <div className="stack">
              <h3>Column mapping</h3>
              {headers.map((header, index) => (
                <FormField key={index} label={header}>
                  <select
                    value={
                      mapping[header] ??
                      (schema.includes(normalizeCsvHeader(header, kind))
                        ? normalizeCsvHeader(header, kind)
                        : "ignore")
                    }
                    onChange={(e) =>
                      stage(text, filename, {
                        ...mapping,
                        [header]: e.target.value,
                      })
                    }
                  >
                    <option value="ignore">Ignore column</option>
                    {schema.map((field) => (
                      <option key={field} value={field}>
                        {field}
                      </option>
                    ))}
                  </select>
                </FormField>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <h3>
            {isQuiz ? "Validation summary" : "Sandbox verification (simulated)"}
          </h3>
          <div className="grid two">
            <div>
              <strong className="stat">{rows.length - invalid.length}</strong>
              <small> Valid rows</small>
            </div>
            <div>
              <strong className="stat error">{invalid.length}</strong>
              <small> Errors</small>
            </div>
          </div>
          {error && (
            <p role="alert" className="notice notice-error">
              {error}
            </p>
          )}
          {!isQuiz && text && (
            <Button
              variant="secondary"
              onClick={() => stage(text, filename, mapping)}
            >
              Re-run mock verification
            </Button>
          )}
          <div className="row wrap space-top">
            <Button
              variant="secondary"
              disabled={!invalid.length}
              onClick={() =>
                downloadFile(
                  "validation-errors.csv",
                  encodeCsv([
                    ["row", "id", "errors"],
                    ...invalid.map((r) => [
                      String(r.line),
                      r.id,
                      r.errors.join("; "),
                    ]),
                  ]),
                )
              }
            >
              Download error report
            </Button>
            <Button
              disabled={busy || !rows.length || !!invalid.length || !!error}
              onClick={() => void commitRows()}
            >
              Commit {rows.length} rows
            </Button>
          </div>
          <small>
            Valid staged rows are applied only to the draft release.
          </small>
        </Card>
      </div>
      <section className="section">
        <div className="row between wrap">
          <h2>Staged {isQuiz ? "question" : "challenge"} preview</h2>
          <div className="row">
            <Button
              variant={!errorsOnly ? "primary" : "secondary"}
              onClick={() => setErrorsOnly(false)}
            >
              All ({rows.length})
            </Button>
            <Button
              variant={errorsOnly ? "primary" : "secondary"}
              onClick={() => setErrorsOnly(true)}
            >
              Errors only ({invalid.length})
            </Button>
          </div>
        </div>
        <Card className="table-card">
          <table>
            <thead>
              <tr>
                {[
                  "Row / ID",
                  isQuiz ? "Question stem" : "Challenge",
                  ...(isQuiz ? ["Type", "Difficulty"] : []),
                  "Concept",
                  "Validation",
                  "Action",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(errorsOnly ? invalid : rows).map((r) => (
                <tr key={`${r.line}-${r.id}`}>
                  <td>
                    {r.line} / {r.id}
                  </td>
                  <td>{r.title}</td>
                  {isQuiz && (
                    <>
                      <td>
                        {Array.isArray(r.question?.answer)
                          ? "Multiple select"
                          : "Single choice"}
                      </td>
                      <td>{r.question?.difficulty}</td>
                    </>
                  )}
                  <td>{r.values.concept_tag}</td>
                  <td>
                    <StatusBadge
                      status={
                        r.errors.length ? `${r.errors.length} errors` : "Passed"
                      }
                      tone={r.errors.length ? "error" : "success"}
                    />
                  </td>
                  <td>
                    <Button variant="secondary" onClick={() => setInspect(r)}>
                      Inspect
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <p className="padded muted">
              Upload a CSV to stage rows for validation.
            </p>
          )}
        </Card>
      </section>
      <section className="section">
        <h2>Current draft content</h2>
        <Card className="list-card">
          {existing.map((item) => (
            <div className="list-row" key={item.id}>
              <span>
                <strong>{"stem" in item ? item.stem : item.title}</strong>
                <br />
                <small>
                  {item.id} · {item.concept}
                </small>
              </span>
              <StatusBadge status="Draft" />
            </div>
          ))}
          {!existing.length && (
            <p className="padded muted">No draft content yet.</p>
          )}
        </Card>
      </section>
      {inspect && (
        <Dialog title="Row validation detail" onClose={() => setInspect(null)}>
          <StatusBadge status={inspect.errors.length ? "Failed" : "Passed"} />
          {inspect.errors.map((e) => (
            <p className="error" key={e}>
              {e}
            </p>
          ))}
          {Object.entries(inspect.values).map(([k, v]) => (
            <div key={k}>
              <strong>{k}</strong>
              <pre>{v}</pre>
            </div>
          ))}
        </Dialog>
      )}
      {clear && (
        <Confirm
          title={`Clear draft ${isQuiz ? "MCQs" : "challenges"}?`}
          message="All draft rows of this activity will be removed. Previously published content remains accessible."
          action="Clear draft"
          onClose={() => setClear(false)}
          onConfirm={async () => {
            if (
              await save(
                isQuiz
                  ? { ...draft, questions: [] }
                  : { ...draft, challenges: [] },
                "Draft content cleared.",
              )
            )
              setClear(false);
          }}
        />
      )}
    </>
  );
}
const narrativeFields: [
  keyof Pick<
    CaseStudy,
    | "problem"
    | "architecture"
    | "implementation"
    | "alternatives"
    | "limitations"
    | "reflection"
  >,
  string,
][] = [
  ["problem", "1. Problem & operational constraints"],
  ["architecture", "2. Architecture"],
  ["implementation", "3. Implementation"],
  ["alternatives", "4. Alternatives & trade-offs"],
  ["limitations", "5. Limitations"],
  ["reflection", "6. Student reflection prompt"],
];
export function CaseEditor() {
  const { draft, save } = useDraft();
  const { busy, notify } = useMock();
  const [form, setForm] = useState(draft?.caseStudy ?? emptyCase);
  if (!draft) return <AsyncState title="Draft not found" />;
  const patch = (change: Partial<CaseStudy>) => setForm({ ...form, ...change });
  return (
    <>
      <EditorHeader draft={draft}>
        <Button
          disabled={busy}
          onClick={() => {
            if (
              !form.title.trim() ||
              (form.kind === "Documented" && !form.sources.length) ||
              form.sources.some(
                (source) => !source.title.trim() || !safeHttpUrl(source.url),
              )
            ) {
              notify(
                "Provide a title and valid HTTP(S) sources for the case study. Documented articles need at least one source.",
                true,
              );
              return;
            }
            void save({ ...draft, caseStudy: form });
          }}
        >
          Save draft
        </Button>
      </EditorHeader>
      <div className="grid detail-grid">
        <div className="stack">
          <Card>
            <h2>Case study metadata</h2>
            <FormField label="Title">
              <input
                value={form.title}
                onChange={(e) => patch({ title: e.target.value })}
              />
            </FormField>
            <div className="grid two">
              <FormField label="Sector">
                <input
                  value={form.sector}
                  onChange={(e) => patch({ sector: e.target.value })}
                />
              </FormField>
              <FormField label="Updated date">
                <input
                  type="date"
                  value={form.updated}
                  onChange={(e) => patch({ updated: e.target.value })}
                />
              </FormField>
            </div>
            <div className="row wrap">
              {(["Documented", "Illustrative"] as const).map((kind) => (
                <label key={kind} className="row">
                  <input
                    type="radio"
                    checked={form.kind === kind}
                    onChange={() => patch({ kind })}
                    name="case-kind"
                  />
                  {kind}
                </label>
              ))}
            </div>
            <FormField label="Executive summary">
              <textarea
                rows={4}
                value={form.summary}
                onChange={(e) => patch({ summary: e.target.value })}
              />
            </FormField>
          </Card>
          <Card>
            <h2>Engineering narrative</h2>
            {narrativeFields.map(([key, label]) => (
              <FormField key={key} label={label}>
                <textarea
                  rows={4}
                  value={form[key]}
                  onChange={(e) => patch({ [key]: e.target.value })}
                />
              </FormField>
            ))}
          </Card>
          <Card>
            <h2>Cover figure & alt text</h2>
            {form.image && (
              <img className="cover" src={form.image} alt={form.alt} />
            )}
            <FormField label="Replace image">
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 1_500_000) {
                    notify("Choose an image smaller than 1.5 MB.", true);
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => patch({ image: String(reader.result) });
                  reader.readAsDataURL(file);
                }}
              />
            </FormField>
            <FormField label="Cover alt text (required for accessibility)">
              <textarea
                rows={2}
                value={form.alt}
                onChange={(e) => patch({ alt: e.target.value })}
              />
            </FormField>
          </Card>
          <Card>
            <div className="row between">
              <h2>Sourced citations</h2>
              <Button
                variant="secondary"
                onClick={() =>
                  patch({
                    sources: [
                      ...form.sources,
                      {
                        title: "",
                        url: "",
                        published_at: null,
                        accessed_at: date(),
                      },
                    ],
                  })
                }
              >
                <Plus size={16} /> Add source
              </Button>
            </div>
            {form.sources.map((s, i) => (
              <div className="stack" key={i}>
                <FormField label="Source title">
                  <input
                    value={s.title}
                    onChange={(e) =>
                      patch({
                        sources: form.sources.map((source, j) =>
                          j === i
                            ? { ...source, title: e.target.value }
                            : source,
                        ),
                      })
                    }
                  />
                </FormField>
                <FormField label="Source URL">
                  <input
                    type="url"
                    value={s.url}
                    onChange={(e) =>
                      patch({
                        sources: form.sources.map((source, j) =>
                          j === i ? { ...source, url: e.target.value } : source,
                        ),
                      })
                    }
                  />
                </FormField>
                <div className="grid two">
                  <FormField label="Published date (optional)">
                    <input
                      type="date"
                      value={s.published_at ?? ""}
                      onChange={(e) =>
                        patch({
                          sources: form.sources.map((source, j) =>
                            j === i
                              ? {
                                  ...source,
                                  published_at: e.target.value || null,
                                }
                              : source,
                          ),
                        })
                      }
                    />
                  </FormField>
                  <FormField label="Accessed date">
                    <input
                      type="date"
                      value={s.accessed_at ?? ""}
                      onChange={(e) =>
                        patch({
                          sources: form.sources.map((source, j) =>
                            j === i
                              ? {
                                  ...source,
                                  accessed_at: e.target.value || null,
                                }
                              : source,
                          ),
                        })
                      }
                    />
                  </FormField>
                </div>
                <Button
                  variant="ghost"
                  onClick={() =>
                    patch({ sources: form.sources.filter((_, j) => i !== j) })
                  }
                >
                  Remove source
                </Button>
              </div>
            ))}
          </Card>
        </div>
        <div className="stack">
          <Card>
            <h2>Publishing checks</h2>
            <Readiness draft={{ ...draft, caseStudy: form }} />
          </Card>
          <Card>
            <h2>Reader preview</h2>
            <CaseArticle
              study={mockArticleContent(form, draft.topic.caseMinutes || 6)}
              allowLocalCover
            />
          </Card>
        </div>
      </div>
    </>
  );
}
export function Publish() {
  const { draft } = useDraft();
  const { state, commit, busy } = useMock();
  const [dialog, setDialog] = useState<"publish" | "unpublish" | null>(null);
  const [tab, setTab] = useState("Topic");
  const [audience, setAudience] = useState<"guest" | "student">("student");
  const [selection, setSelection] = useState<PublishActivity[] | null>(null);
  if (!draft) return <AsyncState title="Draft not found" />;
  const topic = state.topics.find((t) => t.id === draft.topic.id);
  const existing = state.live[draft.topic.id];
  const ready = readiness(draft);
  const readyActivities = publishActivities.filter((_, i) => ready[i + 1][1]);
  const selected = selection ?? readyActivities;
  const previewQuestions = selected.includes("quiz")
    ? draft.questions
    : (existing?.questions ?? []);
  const previewChallenges = selected.includes("debug")
    ? draft.challenges
    : (existing?.challenges ?? []);
  const previewCase = selected.includes("industry")
    ? draft.caseStudy
    : (existing?.caseStudy ?? emptyCase);
  const isLive =
    topic?.status === "published" &&
    topic.version === draft.topic.version &&
    JSON.stringify(draft.questions) === JSON.stringify(existing?.questions) &&
    JSON.stringify(draft.challenges) === JSON.stringify(existing?.challenges) &&
    JSON.stringify(draft.caseStudy) === JSON.stringify(existing?.caseStudy);
  const valid =
    ready[0][1] &&
    selected.length > 0 &&
    selected.every((type) => readyActivities.includes(type)) &&
    state.courses.some(
      (c) =>
        c.id === draft.topic.courseId &&
        c.status === "published" &&
        c.modules.some((m) => m.id === draft.topic.moduleId),
    );
  const canPublish = valid && !isLive;
  const publish = async () => {
    const [major, minor] = (draft.topic.version ?? "v0.0")
      .replace(/^v/, "")
      .split(".")
      .map(Number);
    const version =
      existing?.topic.version === draft.topic.version
        ? `v${major}.${(minor || 0) + 1}`
        : draft.topic.version;
    const published = {
      ...draft.topic,
      status: "published" as const,
      updated: date(),
      version,
      quizCount: previewQuestions.length,
      debugCount: previewChallenges.length,
      caseMinutes: previewCase.title
        ? Math.max(
            1,
            selected.includes("industry")
              ? draft.topic.caseMinutes || 6
              : existing?.topic.caseMinutes || 6,
          )
        : 0,
    };
    const release = {
      topic: published,
      questions: previewQuestions,
      challenges: previewChallenges,
      caseStudy: previewCase,
    };
    if (
      await commit(
        (s) => ({
          ...s,
          attempts: s.attempts.map((a) =>
            a.topicId === published.id && !a.questions
              ? {
                  ...a,
                  questions: attemptQuestions(s, a),
                  releaseVersion: s.live[published.id]?.topic.version,
                }
              : a,
          ),
          topics: s.topics.map((t) => (t.id === published.id ? published : t)),
          live: { ...s.live, [published.id]: release },
          drafts: {
            ...s.drafts,
            [published.id]: {
              ...draft,
              topic: {
                ...draft.topic,
                version,
                status: "published",
                updated: published.updated,
              },
            },
          },
        }),
        "Release published.",
      )
    )
      setDialog(null);
  };
  return (
    <>
      <EditorHeader draft={draft}>
        <Button
          variant="secondary"
          disabled={topic?.status !== "published"}
          onClick={() => setDialog("unpublish")}
        >
          Unpublish
        </Button>
        <Button
          disabled={!canPublish || busy}
          onClick={() => setDialog("publish")}
        >
          Publish release
        </Button>
      </EditorHeader>
      <div className="grid detail-grid">
        <Card>
          <div className="row between">
            <h2>Audience preview</h2>
            <StatusBadge status={`Release ${draft.topic.version}`} />
          </div>
          <div className="row wrap" role="group" aria-label="Preview audience">
            <Button
              variant={audience === "guest" ? "primary" : "secondary"}
              onClick={() => setAudience("guest")}
            >
              Guest
            </Button>
            <Button
              variant={audience === "student" ? "primary" : "secondary"}
              onClick={() => setAudience("student")}
            >
              Student
            </Button>
          </div>
          <p className="muted">
            Preview mode · No learning statistics are recorded.
          </p>
          <div className="row wrap tabs">
            {["Topic", "Quiz", "Debug", "Industry"].map((t) => (
              <Button
                key={t}
                variant={tab === t ? "primary" : "secondary"}
                onClick={() => setTab(t)}
              >
                {t}
              </Button>
            ))}
          </div>
          {tab === "Topic" ? (
            <>
              <h1>{draft.topic.title}</h1>
              <p>{draft.topic.summary}</p>
              <div className="grid three">
                <Card>
                  <ClipboardIcon />
                  {previewQuestions.length} MCQs
                </Card>
                <Card>{previewChallenges.length} challenges</Card>
                <Card>{previewCase.title || "No case study"}</Card>
              </div>
            </>
          ) : tab === "Quiz" ? (
            (audience === "guest"
              ? previewQuestions.slice(0, 3)
              : previewQuestions
            ).map((q) => (
              <div key={q.id}>
                <h3>{q.stem}</h3>
                {q.options.map((o, i) => (
                  <p key={i}>
                    {String.fromCharCode(65 + i)}. {o}
                  </p>
                ))}
              </div>
            ))
          ) : tab === "Debug" ? (
            audience === "guest" ? (
              <p>Sign in to access the debugging lab.</p>
            ) : (
              previewChallenges.map((c) => (
                <div key={c.id}>
                  <h3>{c.title}</h3>
                  <p>{c.description}</p>
                  <pre>{c.starter}</pre>
                </div>
              ))
            )
          ) : previewCase.title ? (
            <CaseArticle
              study={mockArticleContent(
                previewCase,
                draft.topic.caseMinutes || 6,
              )}
              allowLocalCover
            />
          ) : (
            <AsyncState title="No case study in this release" />
          )}
        </Card>
        <Card>
          <h2>Readiness checklist</h2>
          <div className="row between wrap">
            <strong>Lecture details</strong>
            <StatusBadge status={ready[0][1] ? "Ready" : "Missing"} />
          </div>
          {publishActivities.map((type) => (
            <label key={type} className="row between wrap">
              <span className="row">
                <input
                  type="checkbox"
                  checked={selected.includes(type)}
                  disabled={!readyActivities.includes(type) || busy}
                  onChange={() =>
                    setSelection(
                      selected.includes(type)
                        ? selected.filter((t) => t !== type)
                        : [...selected, type],
                    )
                  }
                />
                {activityLabels[type]}
              </span>
              <StatusBadge
                status={readyActivities.includes(type) ? "Ready" : "Missing"}
              />
            </label>
          ))}
          {isLive ? (
            <p className="notice notice-success row">
              <CheckCircle2 size={18} /> Release {draft.topic.version} is live.
            </p>
          ) : valid ? (
            <p className="notice notice-success row">
              <CheckCircle2 size={18} /> Selected activities ready to publish.
            </p>
          ) : (
            <p className="notice">
              Complete lecture details and select at least one ready activity.
            </p>
          )}
          <small>
            Live version:{" "}
            {topic?.status === "published" ? topic.version : "None"}
          </small>
          {topic?.status === "published" && (
            <LinkButton variant="secondary" to={`/topics/${topic.id}`}>
              Open live topic
            </LinkButton>
          )}
        </Card>
      </div>
      {dialog && (
        <Confirm
          title={
            dialog === "publish"
              ? `Publish ${draft.topic.title} ${draft.topic.version}?`
              : `Unpublish ${draft.topic.title}?`
          }
          message={
            dialog === "publish"
              ? "The selected activities and topic metadata will be published together. Unselected live activities are retained."
              : "The topic will be hidden from the student library and saved attempts retained."
          }
          action={
            dialog === "publish" ? "Confirm & publish" : "Unpublish topic"
          }
          onClose={() => setDialog(null)}
          onConfirm={() => {
            if (dialog === "publish") void publish();
            else
              void commit(
                (s) => ({
                  ...s,
                  topics: s.topics.map((t) =>
                    t.id === draft.topic.id ? { ...t, status: "draft" } : t,
                  ),
                }),
                "Topic unpublished.",
              ).then((ok) => {
                if (ok) setDialog(null);
              });
          }}
        />
      )}
    </>
  );
}
function ClipboardIcon() {
  return <CheckCircle2 size={18} />;
}
export function Analytics() {
  const { state } = useMock();
  const [course, setCourse] = useState("");
  const [topic, setTopic] = useState("");
  const [range, setRange] = useState("all");
  const topics = state.topics.filter(
    (t) => (!course || t.courseId === course) && (!topic || t.id === topic),
  );
  const attempts = state.attempts.filter(
    (a) =>
      !a.guest &&
      a.completed &&
      topics.some((t) => t.id === a.topicId) &&
      (range === "all" ||
        Date.parse(a.completed) >= Date.now() - Number(range) * 86400000),
  );
  const results = attempts.flatMap((a) =>
    attemptQuestions(state, a).map((q) => ({
      concept: q.concept,
      missed: !isCorrect(q, a.answers[q.id]),
    })),
  );
  const concepts = [...new Set(results.map((r) => r.concept))];
  const work = topics.flatMap((t) =>
    (state.live[t.id]?.challenges ?? []).map((c) => ({
      topicId: t.id,
      ...c,
      work: state.debug[t.id]?.[c.id],
    })),
  );
  return (
    <>
      <PageTitle
        title="Content analytics"
        detail="Audit mock activity outcomes and identify concepts requiring attention."
      />
      <Card className="filters">
        <FormField label="Course">
          <select
            value={course}
            onChange={(e) => {
              setCourse(e.target.value);
              setTopic("");
            }}
          >
            <option value="">All courses</option>
            {state.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Topic">
          <select value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">All topics</option>
            {state.topics
              .filter((t) => !course || t.courseId === course)
              .map((t) => (
                <option value={t.id} key={t.id}>
                  {t.title}
                </option>
              ))}
          </select>
        </FormField>
        <FormField label="Date range">
          <select value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="all">All time</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </select>
        </FormField>
      </Card>
      <div className="grid three">
        {[
          ["Completed quiz attempts", attempts.length],
          ["Correct answers", results.filter((r) => !r.missed).length],
          ["Debug submissions", work.filter((w) => w.work?.submitted).length],
        ].map(([title, count]) => (
          <Card key={title}>
            <small>{title}</small>
            <h1>{count}</h1>
          </Card>
        ))}
      </div>
      <Card>
        <h2>Most missed concepts</h2>
        {concepts.length ? (
          concepts
            .sort(
              (a, b) =>
                results.filter((r) => r.concept === b && r.missed).length -
                results.filter((r) => r.concept === a && r.missed).length,
            )
            .map((c) => (
              <ProgressStrip
                key={c}
                label={c}
                value={
                  results.filter((r) => r.concept === c && r.missed).length
                }
                total={results.filter((r) => r.concept === c).length}
              />
            ))
        ) : (
          <p className="muted">No completed attempts for these filters.</p>
        )}
      </Card>
      <section className="section">
        <h2>Debugging challenge outcomes</h2>
        <Card className="table-card">
          <table>
            <thead>
              <tr>
                {[
                  "Challenge",
                  "Attempts",
                  "Pass (no hint)",
                  "Hint rate",
                  "Action",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {work.map((c) => (
                <tr key={c.id}>
                  <td>{c.title}</td>
                  <td>{Number(!!c.work?.submitted)}</td>
                  <td>
                    {Number(
                      c.work?.submitted &&
                        !c.work.assisted &&
                        c.work.passed === c.tests.length,
                    )}
                  </td>
                  <td>{c.work?.hints ? "100%" : "0%"}</td>
                  <td>
                    <Link
                      className="text-link"
                      to={`/admin/topics/${c.topicId}/debug`}
                    >
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>
    </>
  );
}
