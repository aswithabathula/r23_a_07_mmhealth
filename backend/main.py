"""FastAPI server. Start with:  uvicorn backend.main:app --reload"""
import io
import os
import time
import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime
from typing import Literal, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel, Field

from . import config, db, generator, pipeline
from .retriever import get_retriever


@asynccontextmanager
async def lifespan(app):
    db.init_db()
    get_retriever()          # load (or build) the vector indexes once at start-up
    yield


app = FastAPI(title="Multimodal Healthcare Decision Support", lifespan=lifespan)

# Allow React dev servers (Vite / CRA) and any configured origins.
_default_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
_cors_env = os.getenv("CORS_ORIGINS", "")
_origins = [o.strip() for o in _cors_env.split(",") if o.strip()] or _default_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ------------------------------------------------------------------ auth
def current_user(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Not logged in")
    user = db.user_from_token(authorization[7:])
    if not user:
        raise HTTPException(401, "Session expired or user disabled")
    return user


def doctor_only(user=Depends(current_user)):
    if user["role"] != "doctor":
        raise HTTPException(403, "Only doctors can use clinical functions")
    return user


def admin_only(user=Depends(current_user)):
    if user["role"] != "admin":
        raise HTTPException(403, "Administrator access required")
    return user


class LoginIn(BaseModel):
    username: str
    password: str


class RegisterIn(BaseModel):
    username: str
    password: str


class ResetPasswordIn(BaseModel):
    username: str
    new_password: str


class DecisionIn(BaseModel):
    decision: str
    note: str = ""


class UserIn(BaseModel):
    username: str
    password: str
    role: str = "doctor"


class ActiveIn(BaseModel):
    active: bool


@app.get("/api/health")
def health():
    info = {"status": "ok", "embedder": config.EMBEDDER, "llm": config.LLM_BACKEND,
            "reference_cases": len(get_retriever().cases)}
    if config.LLM_BACKEND == "ollama":
        info["ollama"] = generator.ollama_status()
    return info


@app.post("/api/login")
def login(body: LoginIn):
    user = db.authenticate(body.username, body.password)
    if not user:
        raise HTTPException(401, "Wrong username or password, or the account is disabled")
    return {"token": db.create_session(user["user_id"]), "role": user["role"],
            "username": user["username"]}


@app.post("/api/register")
def register(body: RegisterIn):
    username = body.username.strip()
    if len(username) < 3:
        raise HTTPException(400, "Username must have at least 3 characters")
    if len(body.password) < 8:
        raise HTTPException(400, "Password must have at least 8 characters")
    if db.get_user_by_username(username):
        raise HTTPException(400, "That username already exists")
    user_id = db.create_user(username, body.password, role="doctor")
    return {"token": db.create_session(user_id), "role": "doctor", "username": username}


@app.post("/api/reset-password")
def reset_password(body: ResetPasswordIn):
    username = body.username.strip()
    if not username:
        raise HTTPException(400, "Username is required")
    if len(body.new_password) < 8:
        raise HTTPException(400, "Password must have at least 8 characters")
    user = db.get_user_by_username(username)
    if not user:
        raise HTTPException(404, "Unknown username")
    if not user["active"]:
        raise HTTPException(403, "This account is disabled")
    db.update_password(username, body.new_password)
    return {"status": "ok", "message": "Password updated. You can now sign in."}


@app.get("/api/me")
def me(user=Depends(current_user)):
    return {"username": user["username"], "role": user["role"]}


# ------------------------------------------------------------------ clinical
class PatientIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    age: int = Field(ge=0, le=130)
    sex: Literal["F", "M", "Other"]
    history: str = Field("", max_length=2000)
    labs: str = Field("", max_length=1000)


class VisitIn(BaseModel):
    visit_date: date
    symptoms: str = Field("", max_length=2000)
    history: str = Field("", max_length=2000)
    labs: str = Field("", max_length=1000)


def _clean(body):
    data = {k: v.strip() if isinstance(v, str) else v for k, v in body.model_dump().items()}
    if "name" in data and not data["name"]:
        raise HTTPException(400, "Name is required")
    return data


def _patient_or_404(patient_id):
    p = db.get_patient(patient_id.strip())
    if not p:
        raise HTTPException(404, "Unknown patient ID")
    return p


@app.get("/api/patients")
def patients(user=Depends(doctor_only)):
    return db.list_patients()


@app.post("/api/patients")
def add_patient(body: PatientIn, user=Depends(doctor_only)):
    return db.get_patient(db.create_patient(_clean(body)))


@app.put("/api/patients/{patient_id}")
def edit_patient(patient_id: str, body: PatientIn, user=Depends(doctor_only)):
    pid = _patient_or_404(patient_id)["patient_id"]
    db.update_patient(pid, _clean(body))
    return db.get_patient(pid)


def _timeline(pid, user):
    return {"patient": db.get_patient(pid), "visits": db.list_visits(pid),
            "cases": db.patient_cases(pid, user["user_id"])}


@app.get("/api/patients/{patient_id}/timeline")
def timeline(patient_id: str, user=Depends(doctor_only)):
    return _timeline(_patient_or_404(patient_id)["patient_id"], user)


@app.post("/api/patients/{patient_id}/visits")
def add_visit(patient_id: str, body: VisitIn, user=Depends(doctor_only)):
    pid = _patient_or_404(patient_id)["patient_id"]
    v = _clean(body)
    if not (v["symptoms"] or v["history"] or v["labs"]):
        raise HTTPException(400, "Enter symptoms, history or lab results")
    if v["visit_date"] > date.today():
        raise HTTPException(400, "Visit date cannot be in the future")
    v["visit_date"] = v["visit_date"].isoformat()
    db.add_visit(pid, user["user_id"], v)
    return _timeline(pid, user)


@app.get("/api/patients/{patient_id}")
def patient(patient_id: str, user=Depends(doctor_only)):
    p = db.get_patient(patient_id.strip())
    if not p:
        raise HTTPException(404, "Unknown patient ID")
    return p


def _read_image(upload: UploadFile) -> Image.Image:
    if upload.content_type not in ("image/png", "image/jpeg"):
        raise HTTPException(400, "Only PNG or JPEG images are accepted")
    data = upload.file.read(config.MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if len(data) > config.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(400, f"File is larger than {config.MAX_UPLOAD_MB} MB")
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception:
        raise HTTPException(400, "The file is not a valid image")
    return img


@app.post("/api/cases")
def create_case(patient_id: str = Form(...), symptoms: str = Form(""),
                mode: str = Form("multimodal"), file: UploadFile = File(...),
                user=Depends(doctor_only)):
    if mode not in pipeline.MODES:
        raise HTTPException(400, f"mode must be one of {pipeline.MODES}")
    record = db.clinical_record(patient_id.strip())
    if not record:
        raise HTTPException(404, "Unknown patient ID")
    img = _read_image(file)
    path = config.UPLOAD_DIR / f"{uuid.uuid4().hex}.png"
    img.convert("RGB").save(path)               # re-encode: strips metadata, one format
    result, evidence = pipeline.analyse(img, record, symptoms, mode)
    case_id = db.save_case(record["patient_id"], user["user_id"], path, symptoms, mode,
                           result, evidence)
    return _case_out(case_id)


def _case_out(case_id):
    case = db.get_case(case_id)
    case["patient"] = db.clinical_record(case["patient_id"], case["created_at"])
    case.pop("file_path", None)
    return case


def _own_case(case_id, user):
    case = db.get_case(case_id)
    if not case or case["user_id"] != user["user_id"]:
        raise HTTPException(404, "Case not found")
    return case


@app.get("/api/cases")
def cases(user=Depends(doctor_only)):
    return db.list_cases(user["user_id"])


@app.get("/api/cases/{case_id}")
def case(case_id: int, user=Depends(doctor_only)):
    _own_case(case_id, user)
    return _case_out(case_id)


@app.get("/api/cases/{case_id}/image")
def case_image(case_id: int, user=Depends(doctor_only)):
    return FileResponse(_own_case(case_id, user)["file_path"], media_type="image/png")


@app.get("/api/reference/{ref_id}/image")
def reference_image(ref_id: str, user=Depends(doctor_only)):
    for c in get_retriever().cases:
        if c["case_id"] == ref_id:
            return FileResponse(config.REF_DIR / c["image_path"], media_type="image/png")
    raise HTTPException(404, "Reference case not found")


@app.post("/api/cases/{case_id}/decision")
def decision(case_id: int, body: DecisionIn, user=Depends(doctor_only)):
    _own_case(case_id, user)
    if body.decision not in ("accept", "reject"):
        raise HTTPException(400, "decision must be 'accept' or 'reject'")
    db.save_decision(case_id, body.decision, body.note.strip())
    return _case_out(case_id)


@app.get("/api/cases/{case_id}/compare")
def compare(case_id: int, user=Depends(doctor_only)):
    """Re-run the same case with image-only, text-RAG and multimodal setups."""
    case = _own_case(case_id, user)
    record = db.clinical_record(case["patient_id"], case["created_at"])
    out = []
    with Image.open(case["file_path"]) as img:
        for mode in pipeline.MODES:
            res, ev = pipeline.analyse(img, record, case["symptoms"], mode)
            out.append({"mode": mode, "status": res["status"], "finding": res["finding"],
                        "confidence": res["confidence"], "evidence_kept": res["kept"],
                        "seconds": res["elapsed_s"], "reason": res["reason"]})
    return out


@app.get("/api/cases/{case_id}/report", response_class=PlainTextResponse)
def report(case_id: int, user=Depends(doctor_only)):
    c = _own_case(case_id, user)
    c = _case_out(case_id)
    r, p = c["result"], c["patient"]
    lines = ["# Decision-support case report", "",
             "> Decision support only. Verify with clinical judgement.", "",
             f"- Case: {c['case_id']}", f"- Patient: {p['patient_id']} ({p['age']}, {p['sex']})",
             f"- Date: {datetime.fromtimestamp(c['created_at']):%Y-%m-%d %H:%M}",
             f"- Setup: {c['mode']}", f"- History: {p['history']}",
             f"- Symptoms entered: {c['symptoms'] or '-'}", "", "## Suggestion"]
    if r["status"] == "ok":
        lines += [f"Finding most supported: **{r['finding']}** (confidence {r['confidence']:.0%})", ""]
        lines += [f"- {cl['text']} [{', '.join(cl['cites'])}]" for cl in r["claims"]]
    else:
        lines += [f"**Insufficient evidence.** {r['reason']}"]
    lines += ["", "## Evidence"]
    for e in c["evidence"]:
        score = f" (score {e['score']})" if e["score"] is not None else ""
        lines.append(f"- [{e['label']}] {e['source_type']} {e['source_ref'] or ''}{score}: {e['text']}")
    lines += ["", "## Doctor decision",
              f"{c['decision'] or 'not recorded'}" + (f" - {c['note']}" if c["note"] else "")]
    return "\n".join(lines)


# ------------------------------------------------------------------ admin
@app.get("/api/users")
def users(user=Depends(admin_only)):
    return db.list_users()


@app.post("/api/users")
def add_user(body: UserIn, user=Depends(admin_only)):
    if body.role not in ("doctor", "admin"):
        raise HTTPException(400, "role must be doctor or admin")
    if len(body.password) < 8:
        raise HTTPException(400, "Password must have at least 8 characters")
    try:
        db.create_user(body.username.strip(), body.password, body.role)
    except Exception:
        raise HTTPException(400, "That username already exists")
    return db.list_users()


@app.post("/api/users/{user_id}/active")
def set_active(user_id: int, body: ActiveIn, user=Depends(admin_only)):
    if user_id == user["user_id"] and not body.active:
        raise HTTPException(400, "You cannot disable your own account")
    db.set_user_active(user_id, body.active)
    return db.list_users()


# Serve built React frontend at "/" when frontend-react/dist exists
_REACT_DIST = config.BASE_DIR / "frontend-react" / "dist"
if _REACT_DIST.is_dir():
    _assets = _REACT_DIST / "assets"
    if _assets.is_dir():
        app.mount("/assets", StaticFiles(directory=_assets), name="react-assets")

    @app.get("/", include_in_schema=False)
    def react_index():
        return FileResponse(_REACT_DIST / "index.html")
