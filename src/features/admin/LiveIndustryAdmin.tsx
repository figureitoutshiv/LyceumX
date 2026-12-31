import { useCallback, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import {
  AsyncState,
  Button,
  Card,
  FormField,
  LinkButton,
  PageTitle,
  StatusBadge,
} from "../../components/ui";
import { quizApi } from "../../services/api/quizAdapter";
import {
  industryApi,
  industryForm,
  industrySections,
  safeHttpUrl,
  type ArticleContent,
  type IndustryDraftForm,
  type IndustrySource,
  type PublishReadiness,
} from "../../services/api/industryAdapter";
import { useQuizResource } from "../quiz/LiveQuiz";
import { CaseArticle } from "../industry/CaseArticle";

function validate(form: IndustryDraftForm) {
  const errors: string[] = [];
  if (!form.title.trim()) errors.push("Case study title is required.");
  if (
    !Number.isInteger(form.structured_body.read_minutes) ||
    form.structured_body.read_minutes < 1 ||
    form.structured_body.read_minutes > 120
  )
    errors.push("Read time must be an integer between 1 and 120 minutes.");
  if (form.cover_path.trim() && !safeHttpUrl(form.cover_path.trim()))
    errors.push("Cover URL must be a valid HTTP or HTTPS URL.");
  if (form.evidence_type === "documented" && !form.sources.length)
    errors.push("Documented case studies require at least one source.");
  const seen = new Set<string>();
  form.sources.forEach((source, index) => {
    if (!source.title.trim()) errors.push(`Source ${index + 1} needs a title.`);
    const url = safeHttpUrl(source.url.trim());
    if (!url)
      errors.push(`Source ${index + 1} needs a valid HTTP or HTTPS URL.`);
    else if (seen.has(url))
      errors.push(`Source ${index + 1} duplicates a URL.`);
    if (url) seen.add(url);
    if (!source.accessed_at)
      errors.push(`Source ${index + 1} needs an accessed date.`);
  });
  return errors;
}

export function LiveIndustryAdmin() {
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
  return <IndustryDraftLoader key={topic.id} topic={topic} />;
}

function IndustryDraftLoader({
  topic,
}: {
  topic: { id: string; title: string };
}) {
  const load = useCallback(() => industryApi.readiness(topic.id), [topic.id]);
  const { result, retry } = useQuizResource(load);
  if (result.status === "loading")
    return <AsyncState kind="loading" title="Loading industry draft" />;
  if (result.status === "error")
    return (
      <AsyncState
        kind="error"
        title="Draft unavailable"
        detail={result.message}
        retry={retry}
      />
    );
  return <IndustryEditor topic={topic} report={result.data} />;
}

function IndustryEditor({
  topic,
  report,
}: {
  topic: { id: string; title: string };
  report: PublishReadiness;
}) {
  const activity = report.activities.find((a) => a.type === "industry");
  const candidate = activity?.draft ?? activity?.live;
  const initial = industryForm(candidate?.preview.case_study);
  const [form, setForm] = useState(initial);
  const [snapshot, setSnapshot] = useState(JSON.stringify(initial));
  const [draftVersion, setDraftVersion] = useState<number | null>(
    activity?.draft?.version_no ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [validation, setValidation] = useState<string[]>([]);
  const dirty = JSON.stringify(form) !== snapshot;
  const patch = (change: Partial<IndustryDraftForm>) => {
    setForm((previous) => ({ ...previous, ...change }));
    setValidation([]);
    setNotice("");
  };
  const section = (
    key: keyof IndustryDraftForm["structured_body"],
    value: string | number,
  ) => {
    setForm((previous) => ({
      ...previous,
      structured_body: { ...previous.structured_body, [key]: value },
    }));
    setValidation([]);
    setNotice("");
  };
  const patchSource = (index: number, change: Partial<IndustrySource>) =>
    patch({
      sources: form.sources.map((source, i) =>
        i === index ? { ...source, ...change } : source,
      ),
    });
  const addSource = () =>
    patch({
      sources: [
        ...form.sources,
        {
          title: "",
          url: "",
          published_at: null,
          accessed_at: new Date().toISOString().slice(0, 10),
          position: form.sources.length,
        },
      ],
    });
  const moveSource = (index: number, direction: number) => {
    const next = [...form.sources];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    patch({
      sources: next.map((source, position) => ({ ...source, position })),
    });
  };
  const removeSource = (index: number) =>
    patch({
      sources: form.sources
        .filter((_, i) => i !== index)
        .map((source, position) => ({ ...source, position })),
    });
  const save = async () => {
    if (busy) return;
    setError("");
    setNotice("");
    const errors = validate(form);
    setValidation(errors);
    if (errors.length) return;
    setBusy(true);
    try {
      const saved = await industryApi.saveDraft(topic.id, form);
      const normalized = industryForm(saved.case_study);
      setForm(normalized);
      setSnapshot(JSON.stringify(normalized));
      setDraftVersion(saved.version_no);
      setNotice(`Industry draft v${saved.version_no} saved.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Draft could not be saved.");
    } finally {
      setBusy(false);
    }
  };
  const preview: ArticleContent = {
    ...form,
    structured_body: { ...form.structured_body },
    cover_path: form.cover_path.trim() || null,
    reviewed_at: form.reviewed_at || null,
  };
  return (
    <>
      <div className="row wrap">
        <LinkButton to="/admin/topics" variant="ghost">
          Back to topics
        </LinkButton>
        <LinkButton
          to={`/admin/topics/${topic.id}/edit?step=mcq`}
          variant="secondary"
        >
          MCQs
        </LinkButton>
        <LinkButton
          to={`/admin/topics/${topic.id}/edit?step=debug`}
          variant="secondary"
        >
          Debugging
        </LinkButton>
      </div>
      <PageTitle
        title={`${topic.title} · Industry case study`}
        detail="Write an evidence-labeled article, add source dates, preview the reader and save a draft."
      >
        <StatusBadge
          status={
            draftVersion !== null
              ? `Draft v${draftVersion}`
              : candidate
                ? `Copy of live v${candidate.version_no}`
                : "New draft"
          }
        />
        {dirty ? (
          <Button variant="secondary" disabled>
            Preview & publish
          </Button>
        ) : (
          <LinkButton
            to={`/admin/topics/${topic.id}/preview`}
            variant="secondary"
          >
            Preview & publish
          </LinkButton>
        )}
      </PageTitle>
      <div className="grid detail-grid">
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          noValidate
        >
          <fieldset disabled={busy} className="industry-form-fieldset">
            <Card>
              <h2>Case study details</h2>
              <FormField label="Title">
                <input
                  value={form.title}
                  onChange={(e) => patch({ title: e.target.value })}
                  required
                />
              </FormField>
              <div className="grid two">
                <FormField label="Sector">
                  <input
                    value={form.sector}
                    onChange={(e) => patch({ sector: e.target.value })}
                  />
                </FormField>
                <FormField label="Evidence type">
                  <select
                    value={form.evidence_type}
                    onChange={(e) =>
                      patch({
                        evidence_type: e.target
                          .value as IndustryDraftForm["evidence_type"],
                      })
                    }
                  >
                    <option value="illustrative">Illustrative</option>
                    <option value="documented">Documented</option>
                  </select>
                </FormField>
              </div>
              <div className="grid two">
                <FormField label="Reviewed date">
                  <input
                    type="date"
                    value={form.reviewed_at}
                    onChange={(e) => patch({ reviewed_at: e.target.value })}
                  />
                </FormField>
                <FormField label="Read time (minutes)">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    step={1}
                    value={
                      Number.isFinite(form.structured_body.read_minutes)
                        ? form.structured_body.read_minutes
                        : ""
                    }
                    onChange={(e) =>
                      section("read_minutes", e.target.valueAsNumber)
                    }
                  />
                </FormField>
              </div>
              <FormField
                label="Cover image URL"
                hint="Optional HTTP or HTTPS image URL."
              >
                <input
                  type="url"
                  value={form.cover_path}
                  onChange={(e) => patch({ cover_path: e.target.value })}
                  placeholder="https://…"
                />
              </FormField>
              <FormField label="Article audio" hint="Upload an MP3, M4A, WAV, or another browser-supported audio file. Audio is stored in Supabase Storage.">
                <div className="stack">
                  <input type="file" accept="audio/*" disabled={busy} onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    setBusy(true); setError("");
                    try { patch({ audio_path: await industryApi.uploadAudio(topic.id, file) }); setNotice("Audio uploaded. Save the article draft to keep this audio attached."); }
                    catch (failure) { setError(failure instanceof Error ? failure.message : "Audio upload failed."); }
                    finally { setBusy(false); event.target.value = ""; }
                  }} />
                  {form.audio_path && <><audio controls preload="none" src={form.audio_path} /><Button type="button" variant="danger" onClick={() => patch({ audio_path: "" })}>Remove audio</Button></>}
                </div>
              </FormField>
              <FormField label="Audio cover image" hint="Optional square artwork shown on the student audiobook player.">
                <div className="stack">
                  <input type="file" accept="image/*" disabled={busy} onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    setBusy(true); setError("");
                    try { patch({ audio_cover_path: await industryApi.uploadAudioCover(topic.id, file) }); setNotice("Audio cover uploaded. Save the article draft to keep it attached."); }
                    catch (failure) { setError(failure instanceof Error ? failure.message : "Audio cover upload failed."); }
                    finally { setBusy(false); event.target.value = ""; }
                  }} />
                  {form.audio_cover_path && <><img className="audio-cover-preview" src={form.audio_cover_path} alt="Audio cover preview" /><Button type="button" variant="danger" onClick={() => patch({ audio_cover_path: "" })}>Remove audio cover</Button></>}
                </div>
              </FormField>
              <FormField
                label="Cover alt text"
                hint="Required for a published cover image."
              >
                <textarea
                  rows={2}
                  value={form.alt_text}
                  onChange={(e) => patch({ alt_text: e.target.value })}
                />
              </FormField>
            </Card>
            <Card>
              <h2>Article sections</h2>
              <small>
                Markdown headings, lists, tables, emphasis and code blocks are
                supported. Raw HTML is ignored.
              </small>
              {industrySections.map(({ key, label }) => (
                <FormField
                  key={key}
                  label={label}
                  hint={
                    [
                      "summary",
                      "problem",
                      "architecture",
                      "implementation",
                    ].includes(key)
                      ? "Required for publication."
                      : undefined
                  }
                >
                  <textarea
                    rows={key === "summary" ? 4 : 6}
                    value={form.structured_body[key]}
                    onChange={(e) => section(key, e.target.value)}
                  />
                </FormField>
              ))}
            </Card>
            <Card>
              <div className="row between wrap">
                <h2>Dated sources</h2>
                <Button type="button" variant="secondary" onClick={addSource}>
                  <Plus size={16} /> Add source
                </Button>
              </div>
              <p className="muted">
                Documented articles require at least one valid source. Sources
                are displayed in this order.
              </p>
              {!form.sources.length && <p>No sources added.</p>}
              {form.sources.map((source, i) => (
                <div className="source-editor" key={i}>
                  <div className="row between wrap">
                    <strong>Source {i + 1}</strong>
                    <div className="row">
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={i === 0}
                        aria-label={`Move source ${i + 1} up`}
                        onClick={() => moveSource(i, -1)}
                      >
                        <ArrowUp size={16} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={i === form.sources.length - 1}
                        aria-label={`Move source ${i + 1} down`}
                        onClick={() => moveSource(i, 1)}
                      >
                        <ArrowDown size={16} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label={`Remove source ${i + 1}`}
                        onClick={() => removeSource(i)}
                      >
                        <Trash2 size={16} />
                      </Button>
                    </div>
                  </div>
                  <FormField label="Source title">
                    <input
                      value={source.title}
                      onChange={(e) =>
                        patchSource(i, { title: e.target.value })
                      }
                    />
                  </FormField>
                  <FormField label="Source URL">
                    <input
                      type="url"
                      value={source.url}
                      onChange={(e) => patchSource(i, { url: e.target.value })}
                      placeholder="https://…"
                    />
                  </FormField>
                  <div className="grid two">
                    <FormField label="Published date (optional)">
                      <input
                        type="date"
                        value={source.published_at ?? ""}
                        onChange={(e) =>
                          patchSource(i, {
                            published_at: e.target.value || null,
                          })
                        }
                      />
                    </FormField>
                    <FormField label="Accessed date">
                      <input
                        type="date"
                        required
                        value={source.accessed_at ?? ""}
                        onChange={(e) =>
                          patchSource(i, {
                            accessed_at: e.target.value || null,
                          })
                        }
                      />
                    </FormField>
                  </div>
                </div>
              ))}
            </Card>
          </fieldset>
          {validation.length > 0 && (
            <div className="notice notice-error" role="alert">
              <strong>Correct the following fields</strong>
              <ul>
                {validation.map((issue, i) => (
                  <li key={i}>{issue}</li>
                ))}
              </ul>
            </div>
          )}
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
          <div className="row between wrap">
            <small>
              {dirty
                ? "Unsaved changes"
                : draftVersion !== null
                  ? "Draft saved"
                  : "Save to create an industry draft"}
            </small>
            <Button type="submit" disabled={busy}>
              <Save size={16} />
              {busy ? "Saving…" : "Save draft"}
            </Button>
          </div>
        </form>
        <Card className="industry-preview">
          <small className="eyebrow">Reader preview</small>
          <CaseArticle study={preview} />
        </Card>
      </div>
    </>
  );
}
