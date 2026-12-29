"""Vector search over the reference cases (data/reference/cases.csv).

Two indexes are kept: one for reference X-ray images, one for their reports.
FAISS is used when installed; otherwise a NumPy fallback gives the same answers.
"""
import csv
import json

import numpy as np
from PIL import Image

from . import config
from .embeddings import get_embedder

try:
    import faiss
except ImportError:  # pragma: no cover
    faiss = None


SCHEMA_VERSION = 2   # bump when the way vectors are built changes -> forces a rebuild


class FlatIP:
    def __init__(self, vectors: np.ndarray):
        self.vectors = np.ascontiguousarray(vectors, dtype="float32")
        self._f = None
        if faiss is not None and len(vectors):
            self._f = faiss.IndexFlatIP(self.vectors.shape[1])
            self._f.add(self.vectors)

    def search(self, q, k):
        k = min(k, len(self.vectors))
        if k == 0:
            return [], []
        q = np.asarray(q, dtype="float32").reshape(1, -1)
        if self._f is not None:
            d, i = self._f.search(q, k)
            return d[0].tolist(), i[0].tolist()
        s = (self.vectors @ q[0])
        idx = np.argsort(-s)[:k]
        return s[idx].tolist(), idx.tolist()


class Retriever:
    def __init__(self):
        self.emb = get_embedder()
        self.cases = self._load_cases()
        self.images = self.texts = None
        self._load_or_build()

    # ---- data ----
    def _load_cases(self):
        path = config.REF_DIR / "cases.csv"
        if not path.exists():
            return []
        with open(path, newline="", encoding="utf8") as f:
            return list(csv.DictReader(f))

    def _paths(self):
        d = config.INDEX_DIR
        return d / f"{self.emb.name}_images.npy", d / f"{self.emb.name}_texts.npy", d / f"{self.emb.name}_meta.json"

    def _load_or_build(self):
        pi, pt, pm = self._paths()
        ids = [c["case_id"] for c in self.cases]
        if pi.exists() and pt.exists() and pm.exists():
            meta = json.loads(pm.read_text())
            if meta.get("case_ids") == ids and meta.get("schema") == SCHEMA_VERSION:
                self.images, self.texts = FlatIP(np.load(pi)), FlatIP(np.load(pt))
                return
        self.build()

    def build(self):
        """Embed every reference image and report, then save the vectors."""
        if not self.cases:
            self.images = self.texts = FlatIP(np.zeros((0, 1), "float32"))
            return
        img_vecs, batch_size, total = [], 32, len(self.cases)
        for start in range(0, total, batch_size):
            imgs = []
            for c in self.cases[start:start + batch_size]:
                with Image.open(config.REF_DIR / c["image_path"]) as im:
                    imgs.append(im.convert("RGB").copy())
            img_vecs.append(self.emb.embed_images(imgs))
            print(f"  embedding images {min(start + batch_size, total)}/{total}", flush=True)
        img_vecs = np.concatenate(img_vecs)
        txt_vecs = []
        for start in range(0, total, 64):
            chunk = self.cases[start:start + 64]
            txt_vecs.append(self.emb.embed_text([f'{c["indication"]}. {c["report"]}' for c in chunk]))
        txt_vecs = np.concatenate(txt_vecs)
        pi, pt, pm = self._paths()
        np.save(pi, img_vecs)
        np.save(pt, txt_vecs)
        pm.write_text(json.dumps({"case_ids": [c["case_id"] for c in self.cases],
                                  "schema": SCHEMA_VERSION}))
        self.images, self.texts = FlatIP(img_vecs), FlatIP(txt_vecs)

    # ---- search ----
    def _search(self, index, vec, k, exclude):
        """exclude: None, one case id, or a set of case ids that must not be returned."""
        if isinstance(exclude, str):
            exclude = {exclude}
        exclude = exclude or set()
        # ask for extra hits so that excluding cases still leaves k results
        scores, ids = index.search(vec, k + len(exclude))
        hits = []
        for s, i in zip(scores, ids):
            case = self.cases[i]
            if case["case_id"] in exclude:
                continue
            hits.append({"case": case, "score": float(s)})
        return hits[:k]

    def search_images(self, vec, k=5, exclude=None):
        return self._search(self.images, vec, k, exclude)

    def search_text(self, vec, k=5, exclude=None):
        return self._search(self.texts, vec, k, exclude)


_retriever = None


def get_retriever():
    global _retriever
    if _retriever is None:
        _retriever = Retriever()
    return _retriever


def reset_retriever():
    global _retriever
    _retriever = None
