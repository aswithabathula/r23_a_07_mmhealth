export const MODE_OPTIONS = [
  { value: "multimodal", label: "Multimodal (image + record + text)" },
  { value: "image_only", label: "Image only" },
  { value: "text_rag", label: "Text RAG only" },
];

export const MODE_LABELS = {
  multimodal: "Multimodal",
  image_only: "Image only",
  text_rag: "Text RAG",
};

export const FINDING_NAMES = {
  normal: "No acute abnormality",
  pneumonia: "Pneumonia (airspace opacity)",
  pleural_effusion: "Pleural effusion",
  cardiomegaly: "Cardiomegaly",
};

export const SOURCE_TYPE_LABELS = {
  similar_case: "Similar X-ray case",
  report_passage: "Report passage",
  patient_record: "Patient record",
};

export function formatFinding(finding) {
  if (!finding) return "—";
  return FINDING_NAMES[finding] || finding.replace(/_/g, " ");
}

export function formatDateTime(unixSeconds) {
  if (!unixSeconds) return "—";
  const d = new Date(unixSeconds * 1000);
  const day = String(d.getDate()).padStart(2, "0");
  const month = d.toLocaleString("en-GB", { month: "short" });
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${day} ${month} ${year} ${hours}:${mins}`;
}

export function formatPercent(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "";
  }
  return `${Math.round(Number(value) * 100)}%`;
}
