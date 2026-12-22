import { useCallback, useState } from "react";
import { useParams } from "react-router-dom";
import { Download, Upload } from "lucide-react";
import {
  AsyncState,
  Button,
  Card,
  Confirm,
  LinkButton,
  PageTitle,
} from "../../components/ui";
import {
  debugApi,
  type DebugImportReport,
} from "../../services/api/debugAdapter";
import { quizApi, type ImportMode } from "../../services/api/quizAdapter";
import { useQuizResource } from "../quiz/LiveQuiz";
import { parseCsvRecords } from "./mcqCsv";
import {
  debugCsvTemplate,
  debugOptionalHeaders,
  debugRequiredHeaders,
  previewTestCounts,
} from "./debugCsv";

function downloadTemplate() {
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", debugCsvTemplate], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "lyceumx-debug-template.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function LiveDebugAdmin() {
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
  return <DebugImporter key={topic.id} topic={topic} />;
}

function DebugImporter({ topic }: { topic: { id: string; title: string } }) {
  const load = useCallback(() => debugApi.draft(topic.id), [topic.id]);
  const { result, retry } = useQuizResource(load);
  const [csv, setCsv] = useState<ReturnType<typeof parseCsvRecords> | null>(
    null,
  );
  const [filename, setFilename] = useState("");
  const [mode, setMode] = useState<ImportMode>("replace_draft");
  const [report, setReport] = useState<DebugImportReport | null>(null);
  const [selected, setSelected] = useState(0);
  const [tab, setTab] = useState<"broken" | "reference">("broken");
  const [busy, setBusy] = useState(false);
  const [validated, setValidated] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(false);

  const stage = (text: string, name: string) => {
    setFilename(name);
    setCsv(null);
    setReport(null);
    setValidated(false);
    setError("");
    setNotice("");
    setSelected(0);
    setTab("broken");
    try {
      setCsv(parseCsvRecords(text));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid CSV");
    }
  };
  const upload = async (file: File) => {
    setBusy(true);
    setCsv(null);
    setReport(null);
    setValidated(false);
    setFilename(file.name);
    setError("");
    setNotice("");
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
    if (!csv || busy) return;
    setBusy(true);
    setValidated(false);
    setError("");
    setNotice("");
    try {
      const next = await debugApi.importCsv(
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
            ? `${next.count} challenges passed server validation.`
            : `${next.count} challenges imported into the draft.`,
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
      const next = await debugApi.publish(topic.id);
      setNotice(
        `Published ${next.count} challenges. The previous release is archived.`,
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
  const cell = (row: string[], name: string) =>
    csv ? (row[csv.headers.indexOf(name)] ?? "") : "";
  const selectedRow = csv?.rows[selected];
  const counts = selectedRow
    ? previewTestCounts(cell(selectedRow, "test_cases"))
    : null;
  return (
    <>
      <LinkButton to="/admin/topics" variant="ghost">
        Back to topics
      </LinkButton>
      <PageTitle
        title={`${topic.title} · Debug CSV importer`}
        detail="Validate Python challenges with visible and hidden test cases, then publish a new debugging release."
      />
      <Card>
        <div className="row between wrap">
          <div>
            <h2>Debug draft</h2>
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
                Version {draft.version_no} · {draft.count} challenges
              </p>
            ) : (
              <p>No debugging draft. Import a CSV to create one.</p>
            )}
          </div>
          <Button
            disabled={busy || !draft?.count}
            onClick={() => setConfirm(true)}
          >
            Publish Debug Draft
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
          <div className="row wrap">
            <Button variant="secondary" onClick={downloadTemplate}>
              <Download size={16} /> Download CSV template
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => stage(debugCsvTemplate, "Example CSV")}
            >
              Load example CSV
            </Button>
          </div>
        </Card>
        <Card>
          <h2>Import mode</h2>
          {(["replace_draft", "append_draft"] as const).map((m) => (
            <label className="row" key={m}>
              <input
                type="radio"
                name="debug-import-mode"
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
                  {m === "replace_draft" ? "Replace draft" : "Append to draft"}
                </strong>
                <br />
                <small>
                  {m === "replace_draft"
                    ? "Replace all challenges in the current draft."
                    : "Keep draft challenges; duplicate IDs are rejected."}
                </small>
              </span>
            </label>
          ))}
          <p className="muted">
            Published challenge history remains pinned to its original release.
          </p>
        </Card>
      </div>
      <Card>
        <h3>Required headers</h3>
        <p className="muted">{debugRequiredHeaders.join(", ")}</p>
        <h3>Optional headers</h3>
        <p className="muted">{debugOptionalHeaders.join(", ")}</p>
        <p>
          Python standard library · 2–12 JSON tests per challenge · at least one
          visible and one hidden test.
        </p>
      </Card>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice notice-success" role="status">
          {notice}
        </p>
      )}
      {csv && (
        <>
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
                    <th>Challenge ID</th>
                    <th>Title</th>
                    <th>Profile</th>
                    <th>Tests</th>
                    <th>Validation</th>
                  </tr>
                </thead>
                <tbody>
                  {csv.rows.map((row, i) => {
                    const tests = previewTestCounts(cell(row, "test_cases"));
                    const rowErrors =
                      report?.errors
                        .filter((e) => e.row === i + 2)
                        .flatMap((e) => e.errors) ?? [];
                    return (
                      <tr key={i}>
                        <td>
                          <Button
                            variant={selected === i ? "primary" : "ghost"}
                            onClick={() => {
                              setSelected(i);
                              setTab("broken");
                            }}
                          >
                            {i + 2}
                          </Button>
                        </td>
                        <td>{cell(row, "challenge_id")}</td>
                        <td>{cell(row, "title")}</td>
                        <td>{cell(row, "dependency_profile")}</td>
                        <td>
                          {tests
                            ? `${tests.visible} visible / ${tests.hidden} hidden`
                            : "Invalid JSON"}
                        </td>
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
          {selectedRow && (
            <Card>
              <h2>{cell(selectedRow, "title") || `Row ${selected + 2}`}</h2>
              <p>{cell(selectedRow, "problem_description")}</p>
              <div className="row wrap" role="group" aria-label="Code preview">
                <Button
                  variant={tab === "broken" ? "primary" : "secondary"}
                  onClick={() => setTab("broken")}
                >
                  Broken code
                </Button>
                <Button
                  variant={tab === "reference" ? "primary" : "secondary"}
                  onClick={() => setTab("reference")}
                >
                  Reference code
                </Button>
              </div>
              <pre className="code-block">
                <code>
                  {cell(
                    selectedRow,
                    tab === "broken" ? "errored_code" : "correct_code",
                  )}
                </code>
              </pre>
              {counts && (
                <p>
                  {counts.visible} visible tests · {counts.hidden} hidden tests
                </p>
              )}
            </Card>
          )}
        </>
      )}
      {report && !report.ok && (
        <Card>
          <h2>Validation errors</h2>
          <p role="alert">
            No challenges were imported. Correct the CSV records and validate
            again.
          </p>
          <ul>
            {report.errors.map((r, i) => (
              <li key={i}>
                <strong>
                  Row {r.row}
                  {r.challenge_id ? ` (${r.challenge_id})` : ""}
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
          title="Publish debug draft?"
          message="The new version becomes the published debugging activity. Previous submissions retain their original challenge and test suite."
          action={busy ? "Publishing…" : "Publish Debug Draft"}
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
          onConfirm={() => void publish()}
        />
      )}
    </>
  );
}
