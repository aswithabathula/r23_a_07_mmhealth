"""Honest evaluation on real data: train / dev / test split.  (Report Sections 8.5 and 10.3)

  * train (70%)  - the only cases the system may retrieve from
  * dev   (15%)  - used to choose EVIDENCE_THRESHOLD
  * test  (15%)  - used ONCE at the end, with the threshold you froze

    python scripts/tune_and_test.py                    # step A: table of thresholds on dev
    python scripts/tune_and_test.py --final 0.62       # step B: final numbers on test

The split is stratified by finding and fixed by a seed, so it is repeatable.
Note: Open-I cases are report-level, so make sure one patient does not appear in several
reports of different splits if you can identify patients (state this limit in your report).
"""
import random
import sys
import time
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

from backend import config, pipeline  # noqa: E402
from backend.embeddings import get_embedder  # noqa: E402
from backend.retriever import get_retriever  # noqa: E402


def split(cases, seed=11):
    """Split by PATIENT when cases.csv has a patient_id (so one patient is never in two splits),
    otherwise by case. Stratified by the finding of each group."""
    groups = defaultdict(list)
    for c in cases:
        groups[c.get("patient_id") or c["case_id"]].append(c)
    by = defaultdict(list)
    for items in groups.values():
        by[items[0]["finding"]].append(items)
    train, dev, test = [], [], []
    for label in sorted(by):
        glist = by[label]
        random.Random(seed).shuffle(glist)
        a, b = int(len(glist) * 0.70), int(len(glist) * 0.85)
        for g in glist[:a]: train += g
        for g in glist[a:b]: dev += g
        for g in glist[b:]: test += g
    return train, dev, test


def run(queries, blocked, mode, classes):
    """Run the pipeline on every query case; only TRAIN cases can be retrieved."""
    rows = []
    for c in queries:
        with Image.open(config.REF_DIR / c["image_path"]) as img:
            res, ev = pipeline.analyse(img, {"history": c["indication"]}, "", mode, exclude_case=blocked)
        labels = {e["label"] for e in ev}
        items = [e for e in ev if e["source_type"] != "patient_record"]
        rows.append({
            "true": c["finding"], "status": res["status"], "pred": res["finding"], "sec": res["elapsed_s"],
            "recall5": (sum(e["finding"] == c["finding"] for e in items) / len(items)) if items else None,
            "claims": [bool(cl["cites"]) and all(x in labels for x in cl["cites"]) for cl in res["claims"]],
            "scores": [res["label_scores"].get(k, 0.0) for k in classes]})
    return rows


def summarise(rows, classes):
    n = len(rows)
    answered = [r for r in rows if r["status"] == "ok"]
    out = {"n": n, "abstain": 1 - len(answered) / n if n else 0,
           "acc_answered": np.mean([r["pred"] == r["true"] for r in answered]) if answered else 0,
           "acc_overall": sum(r["pred"] == r["true"] for r in answered) / n if n else 0,
           "recall5": np.mean([r["recall5"] for r in rows if r["recall5"] is not None] or [0]),
           "grounded": np.mean([x for r in rows for x in r["claims"]] or [0]),
           "sec": np.mean([r["sec"] for r in rows])}
    try:
        from sklearn.metrics import roc_auc_score
        y = [r["true"] for r in rows]
        s = np.array([r["scores"] for r in rows])
        s = s / np.clip(s.sum(1, keepdims=True), 1e-9, None)
        out["auroc"] = roc_auc_score(y, s, multi_class="ovr", labels=classes)
    except Exception:
        out["auroc"] = float("nan")
    return out


def main():
    ret = get_retriever()
    classes = sorted({c["finding"] for c in ret.cases})
    train, dev, test = split(ret.cases)
    blocked = {c["case_id"] for c in dev + test}
    print(f"embedder={get_embedder().name} llm={config.LLM_BACKEND}  train={len(train)} dev={len(dev)} test={len(test)}")
    if "--final" in sys.argv:
        config.EVIDENCE_THRESHOLD = float(sys.argv[sys.argv.index("--final") + 1])
        print(f"FINAL on test set, EVIDENCE_THRESHOLD={config.EVIDENCE_THRESHOLD} (do not change it after this)\n")
        print(f"{'setup':<12}{'acc(answered)':>14}{'acc(overall)':>13}{'abstain':>9}{'AUROC':>8}{'Recall@5':>10}{'grounded':>10}{'sec':>7}")
        for mode in pipeline.MODES:
            m = summarise(run(test, blocked, mode, classes), classes)
            print(f"{mode:<12}{m['acc_answered']:>14.3f}{m['acc_overall']:>13.3f}{m['abstain']:>9.2f}"
                  f"{m['auroc']:>8.3f}{m['recall5']:>10.3f}{m['grounded']:>10.2f}{m['sec']:>7.3f}")
        return
    print("\nTUNING on dev set (multimodal). Pick the threshold with a good balance of accuracy and abstain rate.\n")
    print(f"{'threshold':>9}{'acc(answered)':>15}{'acc(overall)':>14}{'abstain':>9}")
    for t in [0.30, 0.40, 0.50, 0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95]:
        config.EVIDENCE_THRESHOLD = t
        m = summarise(run(dev, blocked, "multimodal", classes), classes)
        print(f"{t:>9.2f}{m['acc_answered']:>15.3f}{m['acc_overall']:>14.3f}{m['abstain']:>9.2f}")
    print("\nThen run:  python scripts/tune_and_test.py --final <chosen threshold>")


if __name__ == "__main__":
    main()
