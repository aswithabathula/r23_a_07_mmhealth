"""Central settings. Every value can be overridden with an environment variable."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.getenv("DATA_DIR", BASE_DIR / "data"))
DB_PATH = DATA_DIR / "app.db"
UPLOAD_DIR = DATA_DIR / "uploads"
REF_DIR = DATA_DIR / "reference"      # reference images + cases.csv
INDEX_DIR = DATA_DIR / "index"        # saved embeddings

EMBEDDER = os.getenv("EMBEDDER", "biomedclip")
LLM_BACKEND = os.getenv("LLM_BACKEND", "extractive")  # extractive | ollama
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.1:8b")
OLLAMA_TIMEOUT = int(os.getenv("OLLAMA_TIMEOUT", "240"))   # seconds; CPU-only machines are slow

TOP_K = int(os.getenv("TOP_K", "5"))                 # hits per retrieval step
MAX_EVIDENCE = int(os.getenv("MAX_EVIDENCE", "5"))   # items kept after verification
EVIDENCE_THRESHOLD = float(os.getenv("EVIDENCE_THRESHOLD", "0.50"))
MIN_EVIDENCE = int(os.getenv("MIN_EVIDENCE", "2"))
MIN_SUPPORT_SHARE = float(os.getenv("MIN_SUPPORT_SHARE", "0.55"))

MAX_UPLOAD_MB = 10
SESSION_HOURS = 8

for _d in (DATA_DIR, UPLOAD_DIR, REF_DIR, INDEX_DIR):
    _d.mkdir(parents=True, exist_ok=True)
