import { useCallback, useState } from "react";
import { useParams } from "react-router-dom";
import { Download, Upload, Check } from "lucide-react";
import {
  AsyncState,
  Button,
  Card,
  Confirm,
  LinkButton,
  PageTitle,
  StatusBadge,
} from "../../components/ui";
import {
  quizApi,
  type ImportMode,
  type ImportReport,
} from "../../services/api/quizAdapter";
import { useQuizResource } from "../quiz/LiveQuiz";
import {
  blueprintTemplate,
  optionalHeaders,
  parseCsvRecords,
  requiredHeaders,
} from "./mcqCsv";

function downloadTemplate() {
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", blueprintTemplate], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "lyceumx-mcq-template.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function LiveQuizTopics() {
  const { result, retry } = useQuizResource(quizApi.adminTopics);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading Content Studio" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Topics unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  return (
    <>
      <PageTitle
        title="Content Studio"
        detail="Manage MCQ, debugging and industry drafts and publish topic releases."
      >
        <LinkButton to="/admin/structure?new=topic">New topic</LinkButton>
        <LinkButton to="/admin/structure" variant="secondary">Manage courses & modules</LinkButton>
      </PageTitle>
      <Card className="list-card">
        {result.data.length ? (
          result.data.map((topic) => (
            <div className="list-row topic-management-row" key={topic.id}>
              <div className="topic-management-info">
                <div className="row wrap">
                  <h3>{topic.title}</h3>
                  <StatusBadge status={topic.status} />
                </div>
                <small className="mono">{topic.slug}</small>
              </div>
              <div className="row wrap topic-management-actions">
                <LinkButton to={`/admin/structure?editTopic=${topic.id}`} variant="secondary">
                  Edit topic details
                </LinkButton>
                <LinkButton to={`/admin/topics/${topic.id}/edit?step=mcq`}>
                  Edit MCQs
                </LinkButton>
                <LinkButton
                  to={`/admin/topics/${topic.id}/edit?step=debug`}
                  variant="secondary"
                >
                  Edit Debug
                </LinkButton>
                <LinkButton
                  to={`/admin/topics/${topic.id}/edit?step=industry`}
                  variant="secondary"
                >
                  Edit Industry
                </LinkButton>
                <LinkButton
                  to={`/admin/topics/${topic.id}/preview`}
                  variant="secondary"
                >
                  Preview & publish
                </LinkButton>
              </div>
            </div>
          ))
        ) : (
          <p className="padded muted">No topics available.</p>
        )}
      </Card>
    </>
  );
}
export function LiveMcqAdmin() {
  const { topicId } = useParams();
  const { result, retry } = useQuizResource(quizApi.adminTopics);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading topic" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Topic unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  const topic = result.data.find((t) => t.id === topicId || t.slug === topicId);
  if (!topic) return <AsyncState title="Topic unavailable" />;
  return <Importer key={topic.id} topic={topic} />;
}
function Importer({ topic }: { topic: { id: string; title: string } }) {
  const load = useCallback(() => quizApi.draft(topic.id), [topic.id]);
  const { result, retry } = useQuizResource(load);
  const [csv, setCsv] = useState<ReturnType<typeof parseCsvRecords> | null>(
    null,
  );
  const [filename, setFilename] = useState("");
  const [mode, setMode] = useState<ImportMode>("replace_draft");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [validated, setValidated] = useState(false);
  const stage = (text: string, name: string) => {
    setFilename(name);
    setReport(null);
    setValidated(false);
    setNotice("");
    setError("");
    setCsv(null);
    try {
      setCsv(parseCsvRecords(text));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid CSV");
    }
  };
  const upload = async (file: File) => {
    setBusy(true);
    setCsv(null);
    setValidated(false);
    setReport(null);
    setNotice("");
    setFilename(file.name);
    setError("");
    try {
      stage(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
        file.name,
      );
    } catch {
      setError("The file must be valid UTF-8 CSV.");
    } finally {
      setBusy(false);
    }
  };
  const importRows = async (preview: boolean) => {
    if (!csv) return;
    setBusy(true);
    setError("");
    setNotice("");
    setValidated(false);
    try {
      const next = await quizApi.importCsv(
        topic.id,
        csv.headers,
        csv.rows,
        mode,
        preview,
      );
      setReport(next);
      setValidated(preview && next.ok);
      if (next.ok) {
        setNotice(
          preview
            ? `${next.count} rows passed server validation.`
            : `${next.count} questions imported into the draft.`,
        );
        if (!preview) retry();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };
  const publish = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const published = await quizApi.publish(topic.id);
      setNotice(
        `Published ${published.count} questions. Previous quiz releases are archived.`,
      );
      setConfirm(false);
      setValidated(false);
      retry();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Publish failed");
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };
  const draft = result.status === "ready" ? result.data : null;
  return (
    <>
      <LinkButton to="/admin/topics" variant="ghost">
        Back to topics
      </LinkButton>
      <PageTitle
        title={`${topic.title} · MCQ CSV importer`}
        detail="Validate and import questions into a quiz draft, then publish the new release."
      />
      <Card>
        <div className="row between wrap">
          <div>
            <h2>Quiz draft</h2>
            {result.status === "loading" ? (
              <p>Loading draft…</p>
            ) : result.status === "error" ? (
              <p role="alert">
                {result.message}{" "}
                <Button onClick={retry} variant="secondary">
                  Retry
                </Button>
              </p>
            ) : draft ? (
              <p>
                Version {draft.version_no} · {draft.count} questions
              </p>
            ) : (
              <p>No quiz draft. Import a CSV to create one.</p>
            )}
          </div>
          <Button
            disabled={busy || !draft?.count}
            onClick={() => setConfirm(true)}
          >
            Publish Quiz Draft
          </Button>
        </div>
      </Card>
      <div className="grid two">
        <Card>
          <h2>Upload CSV</h2>
          <label className="upload">
            <Upload size={24} />
            <span>{filename || "Choose UTF-8 CSV file"}</span>
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(file);
                e.target.value = "";
              }}
            />
          </label>
          <div className="row wrap space-top">
            <Button variant="secondary" onClick={downloadTemplate}>
              <Download size={16} /> Download CSV template
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => stage(blueprintTemplate, "Example CSV")}
            >
              Load example CSV
            </Button>
          </div>
        </Card>
        <Card>
          <h2>Import mode</h2>
          <div className="stack">
            {(["replace_draft", "append_draft"] as const).map((m) => (
              <label className="row" key={m}>
                <input
                  type="radio"
                  name="import-mode"
                  checked={mode === m}
                  disabled={busy}
                  onChange={() => {
                    setMode(m);
                    setReport(null);
                    setValidated(false);
                    setNotice("");
                  }}
                />
                <span>
                  <strong>
                    {m === "replace_draft"
                      ? "Replace draft"
                      : "Append to draft"}
                  </strong>
                  <br />
                  <small>
                    {m === "replace_draft"
                      ? "Replace all questions in the current draft."
                      : "Keep existing draft questions; duplicate IDs are rejected."}
                  </small>
                </span>
              </label>
            ))}
          </div>
          <p className="muted">
            Published questions remain pinned to earlier quiz versions.
          </p>
        </Card>
      </div>
      <Card>
        <h3>Required headers</h3>
        <p className="muted">{requiredHeaders.join(", ")}</p>
        <h3>Optional headers</h3>
        <p className="muted">{optionalHeaders.join(", ")}</p>
      </Card>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice notice-success" role="status">
          <Check size={16} /> {notice}
        </p>
      )}
      {csv && (
        <Card>
          <div className="row between wrap">
            <h2>CSV preview ({csv.rows.length} rows)</h2>
            <div className="row wrap">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void importRows(true)}
              >
                {busy ? "Working…" : "Validate CSV"}
              </Button>
              <Button
                disabled={busy || !validated}
                onClick={() => void importRows(false)}
              >
                Import to draft
              </Button>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Row</th>
                  {csv.headers.map((h, i) => (
                    <th key={i}>{h || "Empty header"}</th>
                  ))}
                  <th>Validation</th>
                </tr>
              </thead>
              <tbody>
                {csv.rows.map((row, i) => {
                  const rowErrors =
                    report?.errors
                      .filter((error) => error.row === i + 2)
                      .flatMap((error) => error.errors) ?? [];
                  return (
                    <tr key={i}>
                      <td>{i + 2}</td>
                      {Array.from(
                        { length: Math.max(row.length, csv.headers.length) },
                        (_, j) => (
                          <td key={j}>{row[j] ?? ""}</td>
                        ),
                      )}
                      <td>
                        {rowErrors.length
                          ? rowErrors.join("; ")
                          : report?.ok
                            ? "Valid"
                            : "Pending"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {report && !report.ok && (
        <Card>
          <h2>Validation errors</h2>
          <p role="alert">
            No questions were imported. Correct the following records and upload
            again.
          </p>
          <ul>
            {report.errors.map((r, i) => (
              <li key={i}>
                <strong>
                  Row {r.row}
                  {r.question_id ? ` (${r.question_id})` : ""}
                </strong>
                <ul>
                  {r.errors.map((e, j) => (
                    <li key={j}>{e}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {confirm && (
        <Confirm
          title="Publish quiz draft?"
          message="The new draft will become the current published quiz. Existing attempts retain their original release."
          action={busy ? "Publishing…" : "Publish Quiz Draft"}
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
          onConfirm={() => void publish()}
        />
      )}
    </>
  );
}
