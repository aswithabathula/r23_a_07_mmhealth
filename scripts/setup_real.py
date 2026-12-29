"""Loads the Open-I chest X-rays and radiology reports, creates accounts, builds indexes.

    python scripts/setup_real.py

Put the Kaggle archive.zip, or the two NLMCXR .tgz files, in Downloads or data/openi.
Each report gets one finding label from keyword rules; unclear reports are skipped.
"""
import csv
import getpass
import random
import re
import shutil
import sys
import tarfile
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend import config, db  # noqa: E402
from backend.retriever import Retriever  # noqa: E402

SRC = config.DATA_DIR / "openi"
KEYWORDS = {
    "cardiomegaly": ["cardiomegaly", "enlarged heart", "heart is enlarged", "cardiac silhouette is enlarged",
                     "enlarged cardiac"],
    "pleural_effusion": ["pleural effusion", "effusions", "effusion"],
    "pneumonia": ["pneumonia", "consolidation", "airspace disease", "airspace opacity", "infiltrate"],
}
NEG = re.compile(r"(no|without|negative for|resolved|clear of)\b[^.]{0,40}$", re.I)


def positive_labels(text):
    found = set()
    low = text.lower()
    for label, words in KEYWORDS.items():
        for w in words:
            for m in re.finditer(re.escape(w), low):
                if not NEG.search(low[max(0, m.start() - 45):m.start()]):
                    found.add(label)
    return found


def parse_report(path):
    root = ET.parse(path).getroot()
    parts = {(a.get("Label") or "").upper(): (a.text or "").strip() for a in root.iter("AbstractText")}
    images = [p.get("id") for p in root.iter("parentImage") if p.get("id")]
    return parts, images


def extract(archive, folder, pattern):
    target = SRC / folder
    done = target / ".complete"
    if done.exists() or (not (SRC / archive).exists() and not (Path.home() / "Downloads" / archive).exists()
                         and any(target.rglob(pattern))):
        return
    source = next((p for p in (SRC / archive, Path.home() / "Downloads" / archive) if p.exists()), None)
    if not source:
        sys.exit(f"{archive} not found. Download it and put it in your Downloads folder or {SRC}")
    print(f"extracting {archive} (this takes a while) ...", flush=True)
    target.mkdir(parents=True, exist_ok=True)
    with tarfile.open(source) as tar:
        if hasattr(tarfile, "data_filter"):
            tar.extractall(target, filter="data")
        else:
            tar.extractall(target)
    done.touch()


def make_row(case_id, img, findings, impression, indication):
    """One usable case, or None when the report does not give a single clear finding."""
    if not (findings or impression):
        return None
    labels = positive_labels(findings + " " + impression)
    if len(labels) == 1:
        label = labels.pop()
    elif not labels and re.search(r"\bno acute|\bnormal\b", impression.lower()):
        label = "normal"
    else:
        return None
    return {"case_id": case_id, "src": img, "finding": label,
            "indication": indication or "not stated",
            "report": f"FINDINGS: {findings} IMPRESSION: {impression}"}


def kaggle_rows():
    """Kaggle copy of the collection (archive.zip). Returns None if it is not present."""
    target = SRC / "kaggle"
    done = target / ".complete"
    if not done.exists():
        places = [folder / name for folder in (SRC, Path.home() / "Downloads")
                  for name in ("archive.zip", "chest-xrays-indiana-university.zip")]
        source = next((p for p in places if p.exists() and zipfile.is_zipfile(p)
                       and "indiana_reports.csv" in zipfile.ZipFile(p).namelist()), None)
        if not source:
            return None
        print(f"extracting {source.name} (this takes a while) ...", flush=True)
        with zipfile.ZipFile(source) as z:
            z.extractall(target)
        done.touch()
    images = {p.name: p for p in target.rglob("*.png")}
    with open(target / "indiana_projections.csv", encoding="utf8") as fh:
        frontal = {r["uid"]: images[r["filename"]] for r in csv.DictReader(fh)
                   if r["projection"] == "Frontal" and r["filename"] in images}
    with open(target / "indiana_reports.csv", encoding="utf8") as fh:
        rows = [make_row(f"IU{r['uid']}", frontal[r["uid"]], r["findings"], r["impression"],
                         r["indication"]) for r in csv.DictReader(fh) if r["uid"] in frontal]
    return [r for r in rows if r]


def load_rows():
    images = {p.stem: p for p in (SRC / "images").rglob("*.png")}
    rows = []
    for xml in sorted((SRC / "reports").rglob("*.xml")):
        try:
            parts, ids = parse_report(xml)
        except ET.ParseError:
            continue
        findings, impression = parts.get("FINDINGS", ""), parts.get("IMPRESSION", "")
        img = next((images[i] for i in ids if i in images), None)
        if not img:
            continue
        row = make_row(xml.stem, img, findings, impression, parts.get("INDICATION", ""))
        if row:
            rows.append(row)
    return rows


def write_set(rows, csv_path, image_dir):
    shutil.rmtree(image_dir, ignore_errors=True)
    image_dir.mkdir(parents=True)
    with open(csv_path, "w", newline="", encoding="utf8") as fh:
        w = csv.DictWriter(fh, ["case_id", "image_path", "finding", "indication", "report"])
        w.writeheader()
        for r in rows:
            name = f"{r['case_id']}.png"
            shutil.copy(r["src"], image_dir / name)
            w.writerow({"case_id": r["case_id"], "image_path": f"{image_dir.name}/{name}",
                        "finding": r["finding"], "indication": r["indication"], "report": r["report"]})


def create_account(role):
    if any(u["role"] == role for u in db.list_users()):
        return
    print(f"\nCreate the {role} account")
    while True:
        name = input("  username: ").strip()
        password = getpass.getpass("  password (8+ characters, hidden while typing): ")
        if len(name) >= 3 and len(password) >= 8 and not db.get_user_by_username(name):
            db.create_user(name, password, role)
            return
        print("  Use a new username (3+ characters) and a password of 8+ characters.")


def main():
    rows = kaggle_rows()
    if rows is None:
        extract("NLMCXR_png.tgz", "images", "*.png")
        extract("NLMCXR_reports.tgz", "reports", "*.xml")
        rows = load_rows()
    if not rows:
        sys.exit("No usable reports found. Check the contents of data/openi.")
    random.Random(3).shuffle(rows)
    groups = {}
    for r in rows:
        groups.setdefault(r["finding"], []).append(r)
    reference, test = [], []
    for label, items in groups.items():
        print(f"  {label}: {len(items)}")
        n = min(4, len(items) // 5)          # kept out of retrieval, for trying the app
        test += items[:n]
        reference += items[n:n + 400]
    write_set(reference, config.REF_DIR / "cases.csv", config.REF_DIR / "images")
    write_set(test, config.DATA_DIR / "test_cases.csv", config.DATA_DIR / "test_images")
    print(f"reference cases: {len(reference)}, test images: {len(test)}")
    db.init_db()
    create_account("doctor")
    create_account("admin")
    print("\nbuilding search indexes (slow on a computer without a GPU) ...", flush=True)
    Retriever().build()
    print("Setup complete. Start the app with: uvicorn backend.main:app --port 8000")


if __name__ == "__main__":
    main()
