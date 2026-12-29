"""The full analysis: encode -> retrieve -> verify -> generate (Figure 8.1)."""
import time

from PIL import Image

from . import config, generator, verifier
from .embeddings import get_embedder
from .retriever import get_retriever

MODES = ("multimodal", "image_only", "text_rag")


def analyse(img: Image.Image, record, symptoms, mode="multimodal", exclude_case=None):
    if mode not in MODES:
        raise ValueError(f"mode must be one of {MODES}")
    t0 = time.perf_counter()
    emb, ret = get_embedder(), get_retriever()

    query_text = " ".join(x for x in [symptoms or "", (record or {}).get("history") or ""] if x).strip()
    img_hits, txt_hits = [], []
    if mode in ("multimodal", "image_only") and img is not None:
        img_hits = ret.search_images(emb.embed_image(img), config.TOP_K, exclude_case)
    if mode in ("multimodal", "text_rag") and query_text:
        txt_hits = ret.search_text(emb.embed_text([query_text])[0], config.TOP_K, exclude_case)

    kept, diag = verifier.verify(img_hits, txt_hits)
    items = verifier.to_evidence_items(kept)
    rec = generator.record_evidence(record, symptoms)

    result = {"mode": mode, "status": diag["status"], "reason": diag.get("reason"),
              "finding": None, "confidence": None, "claims": [], "llm_backend": None,
              "cross_modal_agree": diag.get("cross_modal_agree"),
              "candidates": diag["candidates"], "kept": diag["kept"],
              "label_scores": diag["label_scores"]}
    if diag["status"] == "ok":
        claims, backend = generator.generate(diag["finding"], items, rec)
        result.update(finding=diag["finding"], confidence=diag["confidence"],
                      claims=claims, llm_backend=backend)
    evidence = items + ([rec] if rec else [])
    result["elapsed_s"] = round(time.perf_counter() - t0, 3)
    return result, evidence
