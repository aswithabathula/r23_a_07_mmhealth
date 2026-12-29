import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { IconRefresh } from "../components/Icons";
import {
  MODE_LABELS,
  formatDateTime,
  formatFinding,
  formatPercent,
} from "../constants";

export function HistoryPage({ token, onOpenCase }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");

  const loadCases = useCallback(() => {
    setLoading(true);
    setError("");
    api
      .listCases(token)
      .then((data) => {
        setRows(data);
        setSelectedId((prev) =>
          prev && data.some((r) => String(r.case_id) === String(prev))
            ? prev
            : data[0]
            ? String(data[0].case_id)
            : ""
        );
      })
      .catch((err) => {
        setError(err.message || "Could not load case history.");
      })
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    loadCases();
  }, [loadCases]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (row) =>
        String(row.case_id).includes(q) ||
        String(row.patient_id || "").toLowerCase().includes(q) ||
        String(row.finding || "").toLowerCase().includes(q) ||
        String(row.mode || "").toLowerCase().includes(q) ||
        String(row.decision || "").toLowerCase().includes(q) ||
        String(row.status || "").toLowerCase().includes(q)
    );
  }, [rows, query]);

  return (
    <section className="page-section stack-md">
      <div className="page-header">
        <div>
          <h2>History</h2>
          <p className="page-subtitle">
            Review past analyses and open any case to inspect evidence or update a decision.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={loadCases}
          disabled={loading}
        >
          <IconRefresh size={15} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card loading-panel">
          <span className="spinner" />
          <span>Loading cases…</span>
        </div>
      ) : rows.length === 0 ? (
        <div className="card empty-state">
          <p>No cases yet.</p>
        </div>
      ) : (
        <div className="card stack-md">
          <div className="toolbar">
            <input
              type="search"
              className="search-input"
              placeholder="Filter by case ID, patient, finding, mode, or decision…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="open-case-control">
              <label htmlFor="pick-case" className="sr-only">
                Open a case
              </label>
              <select
                id="pick-case"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {rows.map((r) => (
                  <option key={r.case_id} value={r.case_id}>
                    Case #{r.case_id} ({r.patient_id})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!selectedId}
                onClick={() => onOpenCase(Number(selectedId))}
              >
                Open
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table data-table-interactive">
              <thead>
                <tr>
                  <th>Case ID</th>
                  <th>Date</th>
                  <th>Patient ID</th>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>Finding</th>
                  <th>Confidence</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr
                    key={row.case_id}
                    onClick={() => onOpenCase(row.case_id)}
                    title="Click to open case"
                  >
                    <td>
                      <strong>#{row.case_id}</strong>
                    </td>
                    <td>{formatDateTime(row.created_at)}</td>
                    <td>{row.patient_id}</td>
                    <td>{MODE_LABELS[row.mode] || row.mode}</td>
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
                    <td>{formatPercent(row.confidence) || "—"}</td>
                    <td>
                      {row.decision ? (
                        <span className={`decision-pill decision-${row.decision}`}>
                          {row.decision}
                        </span>
                      ) : (
                        <span className="muted-cell">pending</span>
                      )}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="empty-table-cell">
                      No cases match &ldquo;{query}&rdquo;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
