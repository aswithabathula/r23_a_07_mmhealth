"""Evidence check (Section 8.5 of the report).

Every retrieved item gets a simple, inspectable score:

    final = 0.55 * relevance + 0.15 * source_weight + 0.30 * agreement

relevance    - cosine similarity of the query and the item (0..1)
source_weight- reference X-ray cases are trusted slightly more than text-only passages
agreement    - share of all retrieved evidence (weighted by relevance) that points to
               the same finding label; this is where image and text hits can agree or conflict

Items below the threshold are dropped, duplicates are merged, and the system
abstains ("insufficient evidence") when too little, or conflicting, evidence remains.
"""
from collections import defaultdict

from . import config

SOURCE_WEIGHT = {"similar_case": 1.0, "report_passage": 0.85}


def _impression(report: str) -> str:
    low = report.lower()
    i = low.find("impression:")
    return report[i + len("impression:"):].strip() if i >= 0 else report.strip()


def merge_hits(img_hits, txt_hits):
    """One candidate per reference case; remember which modality found it."""
    merged = {}
    for modality, hits in (("image", img_hits), ("text", txt_hits)):
        for h in hits:
            c = h["case"]
            m = merged.setdefault(c["case_id"], {"case": c, "image": None, "text": None})
            m[modality] = max(0.0, h["score"])
    return list(merged.values())


def verify(img_hits, txt_hits):
    candidates = merge_hits(img_hits, txt_hits)
    for m in candidates:
        scores = [s for s in (m["image"], m["text"]) if s is not None]
        m["relevance"] = min(1.0, max(scores))
        m["source_type"] = "similar_case" if m["image"] is not None else "report_passage"

    total_rel = sum(m["relevance"] for m in candidates) or 1.0
    by_label = defaultdict(float)
    for m in candidates:
        by_label[m["case"]["finding"]] += m["relevance"]

    for m in candidates:
        agreement = by_label[m["case"]["finding"]] / total_rel
        m["agreement"] = agreement
        m["final"] = (0.55 * m["relevance"]
                      + 0.15 * SOURCE_WEIGHT[m["source_type"]]
                      + 0.30 * agreement)

    # drop weak items, merge duplicate report text, keep the best few
    kept, seen = [], set()
    for m in sorted(candidates, key=lambda x: -x["final"]):
        if m["final"] < config.EVIDENCE_THRESHOLD:
            continue
        key = m["case"]["report"].strip().lower()
        if key in seen:
            continue
        seen.add(key)
        kept.append(m)
    kept = kept[: config.MAX_EVIDENCE]

    diag = {"candidates": len(candidates), "kept": len(kept),
            "label_scores": {k: v / total_rel for k, v in by_label.items()}}
    if len(kept) < config.MIN_EVIDENCE:
        diag.update(status="insufficient",
                    reason=f"Only {len(kept)} evidence item(s) passed the check "
                           f"(minimum {config.MIN_EVIDENCE}).")
        return kept, diag

    weights = defaultdict(float)
    for m in kept:
        weights[m["case"]["finding"]] += m["final"]
    finding, top_w = max(weights.items(), key=lambda kv: kv[1])
    share = top_w / sum(weights.values())
    if share < config.MIN_SUPPORT_SHARE:
        diag.update(status="insufficient",
                    reason="The evidence conflicts: no single finding has enough support "
                           f"(best share {share:.0%}).")
        return kept, diag

    img_labels = [h["case"]["finding"] for h in img_hits[:3]]
    txt_labels = [h["case"]["finding"] for h in txt_hits[:3]]
    cross_agree = None
    if img_labels and txt_labels:
        top_img = max(set(img_labels), key=img_labels.count)
        top_txt = max(set(txt_labels), key=txt_labels.count)
        cross_agree = top_img == top_txt

    confidence = share * (sum(m["final"] for m in kept) / len(kept))
    if cross_agree is False:
        confidence *= 0.85           # image and text point to different findings
    diag.update(status="ok", finding=finding, support_share=share,
                confidence=round(min(confidence, 0.99), 3), cross_modal_agree=cross_agree)
    return kept, diag


def to_evidence_items(kept):
    """Label the kept items E1, E2, ... for citation."""
    items = []
    for n, m in enumerate(kept, 1):
        c = m["case"]
        items.append({
            "label": f"E{n}", "source_type": m["source_type"], "source_ref": c["case_id"],
            "text": c["report"], "impression": _impression(c["report"]),
            "finding": c["finding"], "image_path": c["image_path"],
            "score": round(m["final"], 3), "relevance": round(m["relevance"], 3),
            "agreement": round(m["agreement"], 3),
            "found_by": [k for k in ("image", "text") if m[k] is not None],
        })
    return items
