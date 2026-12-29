import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { AuthImage } from "../components/AuthImage";
import { MODE_LABELS, formatDateTime, formatFinding, formatPercent } from "../constants";

const EMPTY_PATIENT = { name: "", age: "", sex: "F", history: "", labs: "" };

function today() {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function Field({ id, label, value, onChange, area, ...rest }) {
  const Tag = area ? "textarea" : "input";
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <Tag id={id} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </div>
  );
}

function PatientForm({ patient, token, onSaved, onCancel }) {
  const [form, setForm] = useState(() => ({
    ...EMPTY_PATIENT,
    ...Object.fromEntries(Object.entries(patient || {}).filter(([, v]) => v !== null)),
  }));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { name, age, sex, history, labs } = form;
      const body = { name, age: Number(age), sex, history, labs };
      onSaved(await api.savePatient(patient?.patient_id, body, token));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card stack-md" onSubmit={submit}>
      <h3>{patient ? `Edit ${patient.patient_id}` : "Register patient"}</h3>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <Field id="p-name" label="Name" value={form.name} onChange={set("name")} required />
      <Field id="p-age" label="Age" type="number" min="0" max="130" value={form.age} onChange={set("age")} required />
      <div className="field">
        <label htmlFor="p-sex">Sex</label>
        <select id="p-sex" value={form.sex} onChange={(e) => set("sex")(e.target.value)}>
          <option value="F">Female</option>
          <option value="M">Male</option>
          <option value="Other">Other</option>
        </select>
      </div>
      <Field id="p-history" label="Medical history" area rows={3} value={form.history} onChange={set("history")} />
      <Field id="p-labs" label="Lab results" area rows={2} value={form.labs} onChange={set("labs")} />
      <div>
        <button type="submit" className="btn btn-primary" disabled={busy}>Save patient</button>{" "}
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function VisitForm({ patientId, token, onSaved }) {
  const blank = { visit_date: today(), symptoms: "", history: "", labs: "" };
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onSaved(await api.addVisit(patientId, form, token));
      setForm(blank);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card stack-md" onSubmit={submit}>
      <h3>Add visit</h3>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <Field id="v-date" label="Visit date" type="date" max={today()} value={form.visit_date} onChange={set("visit_date")} required />
      <Field id="v-symptoms" label="Symptoms" area rows={2} value={form.symptoms} onChange={set("symptoms")} />
      <Field id="v-history" label="New history or diagnosis" area rows={2} value={form.history} onChange={set("history")} />
      <Field id="v-labs" label="Lab results" area rows={2} value={form.labs} onChange={set("labs")} />
      <div><button type="submit" className="btn btn-primary" disabled={busy}>Save visit</button></div>
    </form>
  );
}

function timelineItems({ visits, cases }) {
  const items = [
    ...visits.map((v) => ({ key: `v${v.visit_id}`, time: new Date(`${v.visit_date}T12:00`).getTime() / 1000, visit: v })),
    ...cases.map((c) => ({ key: `c${c.case_id}`, time: c.created_at, scan: c })),
  ];
  return items.sort((a, b) => b.time - a.time);
}

export function PatientsPage({ token, selectedId, onSelect, onOpenCase, onNewCase }) {
  const [patients, setPatients] = useState([]);
  const [query, setQuery] = useState("");
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null); // null | "new" | "edit"
  const [error, setError] = useState("");

  const loadList = useCallback(() => {
    api.listPatients(token).then(setPatients).catch((e) => setError(e.message));
  }, [token]);
  useEffect(loadList, [loadList]);

  const [version, setVersion] = useState(0);
  useEffect(() => {
    setData(null);
    setError("");
    if (!selectedId) return;
    let active = true;
    api.getTimeline(selectedId, token)
      .then((d) => active && setData(d))
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [selectedId, token, version]);

  const q = query.trim().toLowerCase();
  const shown = patients.filter((p) => `${p.patient_id} ${p.name}`.toLowerCase().includes(q));
  const patient = data?.patient;
  const items = data ? timelineItems(data) : [];

  return (
    <section className="page-section stack-md">
      <div className="page-header">
        <h2>Patients</h2>
        <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>Register patient</button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="patients-grid">
        <div className="card stack-sm">
          <input type="search" className="search-input" aria-label="Search patients" placeholder="Search by name or ID" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="patient-list">
            {shown.map((p) => (
              <button type="button" key={p.patient_id} className={`patient-row ${p.patient_id === selectedId ? "active" : ""}`} onClick={() => { setEditing(null); onSelect(p.patient_id); }}>
                <strong>{p.name || p.patient_id}</strong>
                <div className="helper-text">{p.patient_id}, {p.age ?? "age unknown"}, {p.sex || "sex unknown"}</div>
              </button>
            ))}
            {shown.length === 0 && <p className="helper-text">No matching patients.</p>}
          </div>
        </div>

        <div className="stack-md">
          {editing ? (
            <PatientForm
              key={editing}
              patient={editing === "edit" ? patient : null}
              token={token}
              onCancel={() => setEditing(null)}
              onSaved={(p) => { setEditing(null); onSelect(p.patient_id); setVersion((v) => v + 1); loadList(); }}
            />
          ) : !patient ? (
            <div className="card empty-state"><p>Select a patient to see their history, or register a new one.</p></div>
          ) : (
            <>
              <div className="card stack-sm">
                <h3>{patient.name || patient.patient_id}</h3>
                <p>{patient.patient_id}, age {patient.age ?? "unknown"}, {patient.sex || "sex unknown"}</p>
                <p><strong>Initial history:</strong> {patient.history || "None recorded"}</p>
                <p><strong>Initial labs:</strong> {patient.labs || "None recorded"}</p>
                <div>
                  <button type="button" className="btn btn-primary" onClick={onNewCase}>Analyse an X-ray</button>{" "}
                  <button type="button" className="btn btn-secondary" onClick={() => setEditing("edit")}>Edit details</button>
                </div>
              </div>
              <VisitForm key={patient.patient_id} patientId={patient.patient_id} token={token} onSaved={setData} />
              <div className="card stack-md">
                <h3>Medical history timeline</h3>
                {items.length === 0 && <p className="helper-text">No visits or analyses yet.</p>}
                <ol className="timeline">
                  {items.map(({ key, time, visit, scan }) => visit ? (
                    <li key={key}>
                      <strong>Visit, {visit.visit_date}</strong>
                      <div className="helper-text">Recorded by {visit.author}</div>
                      {visit.symptoms && <p>Symptoms: {visit.symptoms}</p>}
                      {visit.history && <p>History: {visit.history}</p>}
                      {visit.labs && <p>Labs: {visit.labs}</p>}
                    </li>
                  ) : (
                    <li key={key}>
                      <strong>X-ray analysis #{scan.case_id}, {formatDateTime(time)}</strong>
                      <AuthImage path={`/api/cases/${scan.case_id}/image`} token={token} alt={`X-ray for case ${scan.case_id}`} />
                      <p>Setup: {MODE_LABELS[scan.mode] || scan.mode}</p>
                      {scan.symptoms && <p>Symptoms: {scan.symptoms}</p>}
                      <p>Suggestion: {scan.finding ? `${formatFinding(scan.finding)} ${formatPercent(scan.confidence) || ""}` : "Insufficient evidence"}</p>
                      <p>Doctor’s decision: {scan.decision || "pending"}{scan.note ? `. ${scan.note}` : ""}</p>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenCase(scan.case_id)}>Open case</button>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
