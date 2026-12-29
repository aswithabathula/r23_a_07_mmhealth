import { useEffect, useState } from "react";
import { api } from "../api";
import { AuthImage } from "../components/AuthImage";
import { EvidenceCard } from "../components/EvidenceCard";
import { IconCheck, IconCompare, IconDownload } from "../components/Icons";
import {
  MODE_LABELS,
  formatDateTime,
  formatFinding,
  formatPercent,
} from "../constants";

export function ResultPage({ caseId, token, onGoHistory, onGoNewCase }) {
  const [caseData, setCaseData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [openLabels, setOpenLabels] = useState({});
  const [highlightedLabel, setHighlightedLabel] = useState(null);

  const [choice, setChoice] = useState("accept");
  const [note, setNote] = useState("");
  const [savingDecision, setSavingDecision] = useState(false);
  const [decisionMessage, setDecisionMessage] = useState("");
  const [decisionError, setDecisionError] = useState("");

  const [downloading, setDownloading] = useState(false);
  const [actionError, setActionError] = useState("");

  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState(null);

  useEffect(() => {
    if (!caseId) {
      setCaseData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    setComparison(null);
    setActionError("");
    setDecisionMessage("");
    setDecisionError("");
    setOpenLabels({});
    setHighlightedLabel(null);

    api
      .getCase(caseId, token)
      .then((data) => {
        if (cancelled) return;
        setCaseData(data);
        setChoice(data.decision === "reject" ? "reject" : "accept");
        setNote(data.note || "");
      })
      .catch((err) => {
        if (cancelled) return;
        setCaseData(null);
        setError(err.message || "Could not load case.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [caseId, token]);

  function toggleEvidence(label) {
    setOpenLabels((prev) => ({ ...prev, [label]: !prev[label] }));
  }

  function jumpToCitation(label) {
    setOpenLabels((prev) => ({ ...prev, [label]: true }));
    setHighlightedLabel(label);
    setTimeout(() => {
      const el = document.getElementById(`evidence-${label}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 30);
    setTimeout(() => {
      setHighlightedLabel((cur) => (cur === label ? null : cur));
    }, 1800);
  }

  async function handleSaveDecision(e) {
    e.preventDefault();
    setSavingDecision(true);
    setDecisionMessage("");
    setDecisionError("");
    try {
      const updated = await api.saveDecision(
        caseId,
        { decision: choice, note },
        token
      );
      setCaseData(updated);
      setDecisionMessage("Decision saved.");
    } catch (err) {
      setDecisionError(err.message || "Could not save decision.");
    } finally {
      setSavingDecision(false);
    }
  }

  async function handleDownloadReport() {
    setDownloading(true);
    setActionError("");
    try {
      const text = await api.getCaseReport(caseId, token);
      const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `case_${caseId}_report.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err.message || "Could not download report.");
    } finally {
      setDownloading(false);
    }
  }

  async function handleCompare() {
    setComparing(true);
    setActionError("");
    try {
      const rows = await api.compareCase(caseId, token);
      setComparison(rows);
    } catch (err) {
      setActionError(err.message || "Could not run setup comparison.");
    } finally {
      setComparing(false);
    }
  }

  if (!caseId) {
    return (
      <section className="page-section">
        <div className="page-header">
          <div>
            <h2>Result</h2>
          </div>
        </div>
        <div className="card empty-state">
          <p>Run an analysis or open a case from History.</p>
          <div className="empty-actions">
            <button type="button" className="btn btn-primary" onClick={onGoNewCase}>
              Start a new case
            </button>
            <button type="button" className="btn btn-secondary" onClick={onGoHistory}>
              Open History
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (loading) {
    return (
      <section className="page-section">
        <div className="card loading-panel">
          <span className="spinner" />
          <span>Loading case #{caseId}…</span>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="page-section">
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      </section>
    );
  }

  if (!caseData) return null;

  const { result: res, patient: p, evidence } = caseData;
  const confidencePct = Math.min(Math.max(Number(res.confidence || 0), 0), 1) * 100;

  return (
    <section className="page-section stack-lg">
      <div className="page-header">
        <div>
          <h2>
            Case {caseData.case_id} · patient {p.patient_id}
          </h2>
          <p className="page-subtitle">
            {formatDateTime(caseData.created_at)} · setup:{" "}
            {MODE_LABELS[caseData.mode] || caseData.mode} · {res.elapsed_s} s ·
            writer: {res.llm_backend || "—"}
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleDownloadReport}
            disabled={downloading}
          >
            <IconDownload size={16} />
            {downloading ? "Preparing…" : "Download case report"}
          </button>
        </div>
      </div>

      {actionError && (
        <div className="alert alert-error" role="alert">
          {actionError}
        </div>
      )}

      <div className="result-grid">
        <div className="stack-md">
          <div className="card">
            <AuthImage
              path={`/api/cases/${caseData.case_id}/image`}
              token={token}
              alt={`Uploaded chest X-ray for case ${caseData.case_id}`}
              caption="Uploaded X-ray"
            />
          </div>

          <div className="record-box">
            <div className="record-title">
              <strong>{p.name || p.patient_id}</strong>
              <span>
                {p.age ?? "—"} · {p.sex || "—"}
              </span>
            </div>
            <dl className="record-details">
              <div>
                <dt>History</dt>
                <dd>{p.history || "—"}</dd>
              </div>
              <div>
                <dt>Labs</dt>
                <dd>{p.labs || "—"}</dd>
              </div>
              <div>
                <dt>Symptoms entered</dt>
                <dd>{caseData.symptoms || "—"}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="stack-md">
          <div className="card">
            {res.status === "ok" ? (
              <div className="stack-md">
                <div>
                  <span className="eyebrow">Most supported finding</span>
                  <h3 className="finding-heading">{formatFinding(res.finding)}</h3>
                </div>

                <div className="confidence-block">
                  <div className="confidence-label">
                    <span>Confidence</span>
                    <strong>{formatPercent(res.confidence)}</strong>
                  </div>
                  <div
                    className="progress-track"
                    role="progressbar"
                    aria-valuenow={Math.round(confidencePct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="progress-fill"
                      style={{ width: `${confidencePct}%` }}
                    />
                  </div>
                </div>

                <div className="claims-list">
                  {res.claims.map((claim, idx) => (
                    <div className="claim-row" key={idx}>
                      <span>{claim.text}</span>
                      <span className="claim-cites">
                        {claim.cites.map((label) => (
                          <button
                            key={label}
                            type="button"
                            className={`cite-badge cite-button ${
                              label.startsWith("R") ? "cite-record" : ""
                            }`}
                            onClick={() => jumpToCitation(label)}
                            title={`Jump to evidence ${label}`}
                          >
                            {label}
                          </button>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="abstain-box" role="status">
                <h3>Insufficient evidence.</h3>
                {res.reason && <p>{res.reason}</p>}
                <p className="abstain-note">
                  No suggestion is shown. Review the image and record directly.
                </p>
              </div>
            )}
          </div>

          <div className="card stack-md">
            <h3>Doctor decision</h3>

            {caseData.decision && (
              <div
                className={`alert ${
                  caseData.decision === "accept" ? "alert-success" : "alert-warning"
                }`}
              >
                <IconCheck size={16} />
                <span>
                  Recorded: <strong>{caseData.decision}</strong> ·{" "}
                  {caseData.note || "no note"} · {formatDateTime(caseData.decided_at)}
                </span>
              </div>
            )}

            {decisionMessage && !caseData.decision && (
              <div className="alert alert-success">{decisionMessage}</div>
            )}
            {decisionError && (
              <div className="alert alert-error">{decisionError}</div>
            )}

            <form onSubmit={handleSaveDecision} className="stack-md">
              <fieldset className="radio-group">
                <legend>Suggestion</legend>
                <label className={`radio-pill ${choice === "accept" ? "selected accept" : ""}`}>
                  <input
                    type="radio"
                    name="decision"
                    value="accept"
                    checked={choice === "accept"}
                    onChange={() => setChoice("accept")}
                  />
                  Accept
                </label>
                <label className={`radio-pill ${choice === "reject" ? "selected reject" : ""}`}>
                  <input
                    type="radio"
                    name="decision"
                    value="reject"
                    checked={choice === "reject"}
                    onChange={() => setChoice("reject")}
                  />
                  Reject
                </label>
              </fieldset>

              <div className="field">
                <label htmlFor="decision-note">Note (optional)</label>
                <input
                  id="decision-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add clinical reasoning or follow-up note"
                />
              </div>

              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={savingDecision}
                >
                  {savingDecision ? "Saving…" : "Save decision"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div className="stack-sm">
        <div className="section-row">
          <h3>Evidence ({evidence.length})</h3>
          {evidence.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                const allOpen = evidence.every((e) => openLabels[e.label]);
                const next = {};
                if (!allOpen) {
                  for (const e of evidence) next[e.label] = true;
                }
                setOpenLabels(next);
              }}
            >
              {evidence.every((e) => openLabels[e.label])
                ? "Collapse all"
                : "Expand all"}
            </button>
          )}
        </div>

        {evidence.length === 0 ? (
          <div className="card empty-inline">No evidence passed the check.</div>
        ) : (
          <div className="stack-sm">
            {evidence.map((item) => (
              <EvidenceCard
                key={item.evidence_id || item.label}
                item={item}
                token={token}
                expanded={Boolean(openLabels[item.label])}
                highlighted={highlightedLabel === item.label}
                onToggle={() => toggleEvidence(item.label)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="card stack-md">
        <div className="section-row">
          <div>
            <h3>Compare setups</h3>
            <p className="page-subtitle">
              Re-run this case with image-only, text-RAG, and multimodal retrieval.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleCompare}
            disabled={comparing}
          >
            {comparing ? (
              <>
                <span className="spinner spinner-sm" />
                Comparing…
              </>
            ) : (
              <>
                <IconCompare size={16} />
                Compare the three setups on this case
              </>
            )}
          </button>
        </div>

        {comparison && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>Finding</th>
                  <th>Confidence</th>
                  <th>Evidence kept</th>
                  <th>Seconds</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((row) => (
                  <tr key={row.mode}>
                    <td>
                      <strong>{MODE_LABELS[row.mode] || row.mode}</strong>
                    </td>
                    <td>
                      <span
                        className={`status-pill status-${
                          row.status === "ok" ? "ok" : "insufficient"
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td>{row.finding ? formatFinding(row.finding) : "—"}</td>
                    <td>{row.confidence !== null && row.confidence !== undefined ? formatPercent(row.confidence) : "—"}</td>
                    <td>{row.evidence_kept}</td>
                    <td>{row.seconds} s</td>
                    <td className="muted-cell">{row.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
