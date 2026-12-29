"""SQLite storage. Tables follow the ER diagram in the report:
USER, PATIENT, IMAGE, CASE, RESULT, EVIDENCE (+ sessions for login tokens)."""
import hashlib
import hmac
import json
import secrets
import sqlite3
import time
from contextlib import contextmanager

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  user_id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  pw_hash TEXT NOT NULL, salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('doctor','admin')),
  active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at REAL NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(user_id));
CREATE TABLE IF NOT EXISTS patients(
  patient_id TEXT PRIMARY KEY, name TEXT, age INTEGER, sex TEXT,
  history TEXT, labs TEXT);
CREATE TABLE IF NOT EXISTS images(
  image_id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id TEXT NOT NULL, file_path TEXT NOT NULL, uploaded_at REAL NOT NULL,
  FOREIGN KEY(patient_id) REFERENCES patients(patient_id));
CREATE TABLE IF NOT EXISTS cases(
  case_id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
  symptoms TEXT, mode TEXT, created_at REAL NOT NULL,
  decision TEXT, note TEXT, decided_at REAL,
  FOREIGN KEY(image_id) REFERENCES images(image_id),
  FOREIGN KEY(user_id) REFERENCES users(user_id));
CREATE TABLE IF NOT EXISTS results(
  result_id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER UNIQUE NOT NULL,
  status TEXT NOT NULL, finding TEXT, confidence REAL,
  suggestion_json TEXT, reason TEXT, elapsed_s REAL, llm_backend TEXT,
  FOREIGN KEY(case_id) REFERENCES cases(case_id));
CREATE TABLE IF NOT EXISTS evidence(
  evidence_id INTEGER PRIMARY KEY AUTOINCREMENT,
  result_id INTEGER NOT NULL, label TEXT, source_type TEXT,
  source_ref TEXT, text TEXT, finding TEXT, score REAL,
  FOREIGN KEY(result_id) REFERENCES results(result_id));
CREATE TABLE IF NOT EXISTS visits(
  visit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id TEXT NOT NULL, user_id INTEGER NOT NULL,
  visit_date TEXT NOT NULL, symptoms TEXT, history TEXT, labs TEXT,
  created_at REAL NOT NULL,
  FOREIGN KEY(patient_id) REFERENCES patients(patient_id),
  FOREIGN KEY(user_id) REFERENCES users(user_id));
"""


def connect():
    conn = sqlite3.connect(config.DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


@contextmanager
def get_db():
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    with get_db() as db:
        db.executescript(SCHEMA)


# ---------- passwords and sessions ----------
def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 200_000)
    return digest.hex(), salt


def verify_password(password, pw_hash, salt):
    return hmac.compare_digest(hash_password(password, salt)[0], pw_hash)


def create_user(username, password, role="doctor"):
    pw_hash, salt = hash_password(password)
    with get_db() as db:
        cur = db.execute(
            "INSERT INTO users(username,pw_hash,salt,role) VALUES(?,?,?,?)",
            (username, pw_hash, salt, role))
        return cur.lastrowid


def authenticate(username, password):
    with get_db() as db:
        row = db.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
    if row and row["active"] and verify_password(password, row["pw_hash"], row["salt"]):
        return dict(row)
    return None


def create_session(user_id):
    token = secrets.token_urlsafe(32)
    with get_db() as db:
        db.execute("INSERT INTO sessions VALUES(?,?,?)", (token, user_id, time.time()))
    return token


def user_from_token(token):
    with get_db() as db:
        row = db.execute(
            "SELECT u.*, s.created_at FROM sessions s JOIN users u ON u.user_id=s.user_id "
            "WHERE s.token=?", (token,)).fetchone()
    if not row or not row["active"]:
        return None
    if time.time() - row["created_at"] > config.SESSION_HOURS * 3600:
        return None
    return dict(row)


def get_user_by_username(username):
    with get_db() as db:
        row = db.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
    return dict(row) if row else None


def update_password(username, new_password):
    user = get_user_by_username(username)
    if not user:
        return False
    pw_hash, salt = hash_password(new_password)
    with get_db() as db:
        db.execute(
            "UPDATE users SET pw_hash=?, salt=? WHERE user_id=?",
            (pw_hash, salt, user["user_id"]),
        )
        db.execute("DELETE FROM sessions WHERE user_id=?", (user["user_id"],))
    return True


def list_users():
    with get_db() as db:
        rows = db.execute("SELECT user_id,username,role,active FROM users ORDER BY user_id").fetchall()
    return [dict(r) for r in rows]


def set_user_active(user_id, active):
    with get_db() as db:
        db.execute("UPDATE users SET active=? WHERE user_id=?", (1 if active else 0, user_id))
        if not active:
            db.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))


# ---------- patients ----------
def upsert_patient(p):
    with get_db() as db:
        db.execute(
            "INSERT OR REPLACE INTO patients VALUES(?,?,?,?,?,?)",
            (p["patient_id"], p.get("name"), p.get("age"), p.get("sex"),
             p.get("history"), p.get("labs")))


def get_patient(patient_id):
    with get_db() as db:
        row = db.execute("SELECT * FROM patients WHERE patient_id=?", (patient_id,)).fetchone()
    return dict(row) if row else None


def list_patients():
    with get_db() as db:
        return [dict(r) for r in db.execute("SELECT * FROM patients ORDER BY patient_id")]


def create_patient(p):
    """Insert with a generated PTnnnn ID."""
    with get_db() as db:
        db.execute("BEGIN IMMEDIATE")
        n = db.execute("SELECT MAX(CAST(SUBSTR(patient_id,3) AS INTEGER)) FROM patients "
                       "WHERE patient_id LIKE 'PT%'").fetchone()[0] or 0
        pid = f"PT{n + 1:04d}"
        db.execute("INSERT INTO patients VALUES(?,?,?,?,?,?)",
                   (pid, p["name"], p["age"], p["sex"], p["history"], p["labs"]))
    return pid


def update_patient(patient_id, p):
    with get_db() as db:
        db.execute("UPDATE patients SET name=?, age=?, sex=?, history=?, labs=? WHERE patient_id=?",
                   (p["name"], p["age"], p["sex"], p["history"], p["labs"], patient_id))


def add_visit(patient_id, user_id, v):
    with get_db() as db:
        db.execute("INSERT INTO visits(patient_id,user_id,visit_date,symptoms,history,labs,created_at) "
                   "VALUES(?,?,?,?,?,?,?)",
                   (patient_id, user_id, v["visit_date"], v["symptoms"], v["history"], v["labs"],
                    time.time()))


def list_visits(patient_id):
    with get_db() as db:
        rows = db.execute(
            "SELECT v.*, u.username AS author FROM visits v JOIN users u ON u.user_id=v.user_id "
            "WHERE v.patient_id=? ORDER BY v.visit_date DESC, v.visit_id DESC", (patient_id,))
        return [dict(r) for r in rows]


def clinical_record(patient_id, before=None):
    """Patient row plus visit entries recorded up to `before`: all history, newest labs."""
    record = get_patient(patient_id)
    if not record:
        return None
    visits = [v for v in list_visits(patient_id) if before is None or v["created_at"] <= before]
    visits.sort(key=lambda v: (v["visit_date"], v["visit_id"]))
    notes = [record["history"]] + [v["history"] for v in visits]
    record["history"] = "; ".join(x for x in notes if x)
    labs = [v["labs"] for v in visits if v["labs"]]
    if labs:
        record["labs"] = labs[-1]
    return record


def patient_cases(patient_id, user_id):
    with get_db() as db:
        rows = db.execute(
            "SELECT c.case_id, c.created_at, c.symptoms, c.mode, c.decision, c.note, "
            "r.status, r.finding, r.confidence FROM cases c "
            "JOIN images i ON i.image_id=c.image_id LEFT JOIN results r ON r.case_id=c.case_id "
            "WHERE i.patient_id=? AND c.user_id=? ORDER BY c.case_id DESC", (patient_id, user_id))
        return [dict(r) for r in rows]


# ---------- cases ----------
def save_case(patient_id, user_id, file_path, symptoms, mode, result, evidence):
    """Store image, case, result and evidence rows in one transaction."""
    with get_db() as db:
        image_id = db.execute(
            "INSERT INTO images(patient_id,file_path,uploaded_at) VALUES(?,?,?)",
            (patient_id, str(file_path), time.time())).lastrowid
        case_id = db.execute(
            "INSERT INTO cases(image_id,user_id,symptoms,mode,created_at) VALUES(?,?,?,?,?)",
            (image_id, user_id, symptoms, mode, time.time())).lastrowid
        result_id = db.execute(
            "INSERT INTO results(case_id,status,finding,confidence,suggestion_json,reason,"
            "elapsed_s,llm_backend) VALUES(?,?,?,?,?,?,?,?)",
            (case_id, result["status"], result.get("finding"), result.get("confidence"),
             json.dumps(result.get("claims", [])), result.get("reason"),
             result.get("elapsed_s"), result.get("llm_backend"))).lastrowid
        for ev in evidence:
            db.execute(
                "INSERT INTO evidence(result_id,label,source_type,source_ref,text,finding,score) "
                "VALUES(?,?,?,?,?,?,?)",
                (result_id, ev["label"], ev["source_type"], ev.get("source_ref"),
                 ev["text"], ev.get("finding"), ev.get("score")))
    return case_id


def get_case(case_id):
    with get_db() as db:
        c = db.execute(
            "SELECT c.*, i.patient_id, i.file_path FROM cases c JOIN images i "
            "ON i.image_id=c.image_id WHERE c.case_id=?", (case_id,)).fetchone()
        if not c:
            return None
        r = db.execute("SELECT * FROM results WHERE case_id=?", (case_id,)).fetchone()
        ev = db.execute("SELECT * FROM evidence WHERE result_id=? ORDER BY evidence_id",
                        (r["result_id"],)).fetchall() if r else []
    case = dict(c)
    case["result"] = dict(r) if r else None
    if case["result"]:
        case["result"]["claims"] = json.loads(case["result"].pop("suggestion_json") or "[]")
    case["evidence"] = [dict(e) for e in ev]
    return case


def list_cases(user_id):
    with get_db() as db:
        rows = db.execute(
            "SELECT c.case_id, i.patient_id, c.created_at, c.decision, c.mode, "
            "r.status, r.finding, r.confidence FROM cases c "
            "JOIN images i ON i.image_id=c.image_id "
            "LEFT JOIN results r ON r.case_id=c.case_id "
            "WHERE c.user_id=? ORDER BY c.case_id DESC", (user_id,)).fetchall()
    return [dict(r) for r in rows]


def save_decision(case_id, decision, note):
    with get_db() as db:
        db.execute("UPDATE cases SET decision=?, note=?, decided_at=? WHERE case_id=?",
                   (decision, note, time.time(), case_id))
