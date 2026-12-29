import { SOURCE_TYPE_LABELS, formatFinding } from "../constants";
import { AuthImage } from "./AuthImage";
import { IconChevronDown } from "./Icons";

export function EvidenceCard({ item, token, expanded, highlighted, onToggle }) {
  const kind = SOURCE_TYPE_LABELS[item.source_type] || item.source_type;
  const hasScore = item.score !== null && item.score !== undefined;

  return (
    <article
      id={`evidence-${item.label}`}
      className={`evidence-card ${expanded ? "open" : ""} ${
        highlighted ? "highlighted" : ""
      }`}
    >
      <button
        type="button"
        className="evidence-header"
        onClick={onToggle}
        aria-expanded={expanded}
      >
        <div className="evidence-header-left">
          <span
            className={`cite-badge ${
              item.source_type === "patient_record" ? "cite-record" : ""
            }`}
          >
            {item.label}
          </span>
          <span className="evidence-kind">{kind}</span>
          {item.source_ref && (
            <span className="evidence-ref">{item.source_ref}</span>
          )}
        </div>
        <div className="evidence-header-right">
          {hasScore && (
            <span className="score-pill">score {Number(item.score).toFixed(2)}</span>
          )}
          <span className={`chevron ${expanded ? "rotated" : ""}`}>
            <IconChevronDown size={16} />
          </span>
        </div>
      </button>

      {expanded && (
        <div className="evidence-body">
          {item.source_type === "similar_case" && item.source_ref ? (
            <div className="evidence-grid">
              <AuthImage
                path={`/api/reference/${encodeURIComponent(item.source_ref)}/image`}
                token={token}
                alt={`Reference X-ray ${item.source_ref}`}
                caption={`Reference ${item.source_ref}`}
              />
              <div className="evidence-text-col">
                <p className="evidence-text">{item.text}</p>
                {item.finding && (
                  <div className="evidence-meta">
                    <span className="meta-label">Labelled finding:</span>{" "}
                    <span className="finding-chip">
                      {formatFinding(item.finding)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="evidence-text-col">
              <p className="evidence-text">{item.text}</p>
              {item.finding && (
                <div className="evidence-meta">
                  <span className="meta-label">Labelled finding:</span>{" "}
                  <span className="finding-chip">
                    {formatFinding(item.finding)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
