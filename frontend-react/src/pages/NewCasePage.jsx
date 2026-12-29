import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { IconUpload } from "../components/Icons";
import { MODE_OPTIONS } from "../constants";

const ACCEPTED_TYPES = new Set(["image/png", "image/jpeg"]);
const MAX_MB = 10;

export function NewCasePage({ token, onCaseCreated, initialPatientId = "" }) {
  const [patientId, setPatientId] = useState(initialPatientId);
  const [record, setRecord] = useState(null);
  const [patientStatus, setPatientStatus] = useState("idle"); // idle | loading | found | error
  const [patientError, setPatientError] = useState("");

  const [symptoms, setSymptoms] = useState("");
  const [mode, setMode] = useState("multimodal");

  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [fileError, setFileError] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const fileInputRef = useRef(null);

  // Debounced patient record lookup
  useEffect(() => {
    const trimmed = patientId.trim();
    if (!trimmed) {
      setRecord(null);
      setPatientStatus("idle");
      setPatientError("");
      return;
    }

    let cancelled = false;
    setPatientStatus("loading");
    setPatientError("");

    const timer = setTimeout(() => {
      api
        .getPatient(trimmed, token)
        .then((data) => {
          if (cancelled) return;
          setRecord(data);
          setPatientStatus("found");
        })
        .catch((err) => {
          if (cancelled) return;
          setRecord(null);
          setPatientStatus("error");
          setPatientError(err.message || "Unknown patient ID");
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [patientId, token]);

  // Clean up object URL for preview
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleSelectFile(selected) {
    setFileError("");
    setSubmitError("");
    if (!selected) return;

    if (!ACCEPTED_TYPES.has(selected.type)) {
      setFile(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setFileError("Only PNG or JPEG images are accepted.");
      return;
    }

    if (selected.size > MAX_MB * 1024 * 1024) {
      setFile(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setFileError(`File is larger than ${MAX_MB} MB.`);
      return;
    }

    const nextUrl = URL.createObjectURL(selected);
    setFile(selected);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) handleSelectFile(dropped);
  }

  function clearFile() {
    setFile(null);
    setFileError("");
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleAnalyse(e) {
    e.preventDefault();
    if (!record || !file) return;
    setSubmitError("");
    setSubmitting(true);
    try {
      const created = await api.createCase(
        { patientId: record.patient_id, symptoms, mode, file },
        token
      );
      onCaseCreated(created.case_id);
    } catch (err) {
      setSubmitError(err.message || "Failed to analyse case.");
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit = Boolean(record && file && !submitting);

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <h2>New case</h2>
          <p className="page-subtitle">
            Look up a patient record, attach a chest X-ray, and run verified evidence retrieval.
          </p>
        </div>
      </div>

      {submitError && (
        <div className="alert alert-error" role="alert">
          {submitError}
        </div>
      )}

      <form onSubmit={handleAnalyse} className="new-case-grid">
        <div className="card stack-md">
          <div className="field">
            <label htmlFor="patient-id">Patient ID</label>
            <input
              id="patient-id"
              type="text"
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              placeholder="e.g. PT0001"
              autoComplete="off"
            />
          </div>

          {patientStatus === "loading" && (
            <div className="inline-status">
              <span className="spinner spinner-sm" />
              Looking up patient record…
            </div>
          )}

          {patientStatus === "found" && record && (
            <div className="record-box">
              <div className="record-title">
                <strong>{record.name || record.patient_id}</strong>
                <span>
                  {record.age ?? "—"} · {record.sex || "—"}
                </span>
              </div>
              <dl className="record-details">
                <div>
                  <dt>History</dt>
                  <dd>{record.history || "—"}</dd>
                </div>
                <div>
                  <dt>Labs</dt>
                  <dd>{record.labs || "—"}</dd>
                </div>
              </dl>
            </div>
          )}

          {patientStatus === "error" && (
            <div className="alert alert-warning">{patientError}</div>
          )}

          <div className="field">
            <label htmlFor="symptoms">Symptoms today</label>
            <textarea
              id="symptoms"
              rows={4}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder="e.g. fever and cough for five days"
            />
          </div>

          <div className="field">
            <label htmlFor="analysis-mode">Analysis setup</label>
            <select
              id="analysis-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              {MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="card stack-md">
          <div className="field">
            <label htmlFor="xray-upload">Chest X-ray (PNG or JPEG)</label>
            <div
              className={`dropzone ${isDragging ? "dragging" : ""} ${
                previewUrl ? "has-preview" : ""
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !previewUrl && fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !previewUrl) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
            >
              <input
                ref={fileInputRef}
                id="xray-upload"
                type="file"
                accept="image/png,image/jpeg"
                className="sr-only"
                onChange={(e) => handleSelectFile(e.target.files?.[0])}
              />

              {previewUrl ? (
                <div className="preview-wrap">
                  <img src={previewUrl} alt="Chest X-ray preview" className="preview-img" />
                  <div className="preview-footer">
                    <span className="file-name">
                      {file?.name} ({((file?.size || 0) / 1024).toFixed(0)} KB)
                    </span>
                    <div className="preview-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm danger-text"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearFile();
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="dropzone-prompt">
                  <div className="dropzone-icon">
                    <IconUpload size={26} />
                  </div>
                  <p className="dropzone-title">
                    Drag and drop an X-ray here, or <span>browse files</span>
                  </p>
                  <p className="dropzone-sub">PNG or JPEG up to {MAX_MB} MB</p>
                </div>
              )}
            </div>
          </div>

          {fileError && (
            <div className="alert alert-error" role="alert">
              {fileError}
            </div>
          )}

          <div className="form-actions">
            <button type="submit" className="btn btn-primary btn-lg" disabled={!canSubmit}>
              {submitting ? (
                <>
                  <span className="spinner spinner-light" />
                  Retrieving evidence and checking it…
                </>
              ) : (
                "Analyse"
              )}
            </button>
            {!canSubmit && !submitting && (
              <p className="helper-text">
                Enter a valid patient ID and upload a PNG or JPEG X-ray to enable analysis.
              </p>
            )}
          </div>
        </div>
      </form>
    </section>
  );
}
