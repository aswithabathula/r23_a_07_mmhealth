"""Leave-one-out evaluation of the three setups (Section 10.3 of the report).

For each reference case the case itself is removed from retrieval (no leakage), then the
pipeline runs in image_only, text_rag and multimodal mode.

    python scripts/evaluate.py            # uses up to 120 cases
    python scripts/evaluate.py 400        # use more cases

Measures: finding accuracy, Recall@5 (share of top-5 hits with the right finding),
abstain rate, groundedness (share of sentences with valid citations), mean seconds.
"""
import random
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from PIL import Image  # noqa: E402

from backend import config, pipeline  # noqa: E402
from backend.embeddings import get_embedder  # noqa: E402
from backend.retriever import get_retriever  # noqa: E402


def main(limit=120):
    ret = get_retriever()
    emb = get_embedder()
    cases = list(ret.cases)
    random.Random(1).shuffle(cases)
    cases = cases[:limit]
    print(f"embedder={emb.name}  llm={config.LLM_BACKEND}  cases={len(cases)}\n")
    print(f"{'setup':<12}{'accuracy':>10}{'recall@5':>10}{'abstain':>10}{'grounded':>10}{'sec/case':>10}")
    for mode in pipeline.MODES:
        correct = answered = abstain = claims_total = claims_ok = 0
        recall_sum, recall_n, secs = 0.0, 0, 0.0
        for c in cases:
            with Image.open(config.REF_DIR / c["image_path"]) as img:
                record = {"history": c["indication"]}
                res, ev = pipeline.analyse(img, record, "", mode, exclude_case=c["case_id"])
            secs += res["elapsed_s"]
            items = [e for e in ev if e["source_type"] != "patient_record"]
            if items:
                recall_sum += sum(e["finding"] == c["finding"] for e in items) / len(items)
                recall_n += 1
            if res["status"] == "ok":
                answered += 1
                correct += res["finding"] == c["finding"]
                labels = {e["label"] for e in ev}
                for cl in res["claims"]:
                    claims_total += 1
                    claims_ok += bool(cl["cites"]) and all(x in labels for x in cl["cites"])
            else:
                abstain += 1
        n = len(cases)
        print(f"{mode:<12}{(correct / answered if answered else 0):>10.2f}"
              f"{(recall_sum / recall_n if recall_n else 0):>10.2f}{abstain / n:>10.2f}"
              f"{(claims_ok / claims_total if claims_total else 0):>10.2f}{secs / n:>10.3f}")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 120)
