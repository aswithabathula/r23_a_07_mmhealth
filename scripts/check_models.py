"""Checks that the REAL models work before you start the app.

    python scripts/check_models.py

Windows PowerShell:   $env:EMBEDDER="biomedclip"; $env:LLM_BACKEND="ollama"; python scripts/check_models.py
macOS/Linux:          EMBEDDER=biomedclip LLM_BACKEND=ollama python scripts/check_models.py
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

from backend import config, generator  # noqa: E402
from backend.embeddings import get_embedder  # noqa: E402


def main():
    print(f"EMBEDDER={config.EMBEDDER}   LLM_BACKEND={config.LLM_BACKEND}\n")
    print("1) Image-text model ...")
    t = time.time()
    try:
        emb = get_embedder()
    except Exception as e:
        sys.exit(f"   FAILED to load '{config.EMBEDDER}': {e}\n   (BiomedCLIP needs: pip install -r requirements-real.txt and internet for the first download)")
    print(f"   loaded '{emb.name}' in {time.time() - t:.1f}s")
    img = Image.fromarray((np.random.default_rng(0).random((256, 256)) * 255).astype("uint8"))
    v = emb.embed_images([img, img])
    tv = emb.embed_text(["fever and cough", "enlarged heart"])
    print(f"   image vector size {v.shape[1]}, text vector size {tv.shape[1]}  -> OK")

    print("\n2) Language model ...")
    if config.LLM_BACKEND != "ollama":
        print("   LLM_BACKEND is not 'ollama' -> using the built-in extractive writer (no model needed).")
    else:
        st = generator.ollama_status()
        print("   Ollama status:", st)
        if not st["reachable"]:
            sys.exit(f"   Ollama is not reachable at {config.OLLAMA_URL}. Install it from https://ollama.com and start it.")
        if not st["model_present"]:
            sys.exit(f"   Model not downloaded. Run:  ollama pull {config.OLLAMA_MODEL}")
        items = [{"label": "E1", "text": "FINDINGS: The cardiac silhouette is enlarged. IMPRESSION: Cardiomegaly.",
                  "finding": "cardiomegaly", "source_ref": "REF-1", "impression": "Cardiomegaly."},
                 {"label": "E2", "text": "FINDINGS: Marked enlargement of the heart shadow. IMPRESSION: Enlarged cardiac silhouette.",
                  "finding": "cardiomegaly", "source_ref": "REF-2", "impression": "Enlarged cardiac silhouette."}]
        rec = {"label": "R1", "text": "Age 70, M. History: Hypertension for 10 years."}
        t = time.time()
        claims, backend = generator.generate("cardiomegaly", items, rec)
        print(f"   writer used: {backend}  ({time.time() - t:.1f}s)")
        for c in claims:
            print("   -", c["text"], c["cites"])
        if backend != "ollama":
            print("   The model answer was rejected or failed, so the safe fallback writer was used.")
            print("   Try a longer OLLAMA_TIMEOUT, or check `ollama run llama3.1:8b` works in a terminal.")
    print("\nDone.")


if __name__ == "__main__":
    main()
