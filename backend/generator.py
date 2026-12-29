"""Writes the draft suggestion. Every sentence must cite evidence labels such as [E1] or [R1].

extractive - builds sentences straight from the evidence (no model, always works)
ollama     - asks a local LLM (e.g. Llama 3.1 via Ollama) and then CHECKS the answer:
             sentences without a valid citation are removed.
"""
import re

import requests

from . import config

DISPLAY = {"normal": "no acute abnormality", "pneumonia": "pneumonia (airspace opacity)",
           "pleural_effusion": "pleural effusion", "cardiomegaly": "cardiomegaly (enlarged heart)"}
CITE_RE = re.compile(r"\[((?:[ER]\d+)(?:\s*,\s*[ER]\d+)*)\]")


def display(finding):
    return DISPLAY.get(finding, finding.replace("_", " "))


def record_evidence(record, symptoms):
    """Patient record + typed symptoms become the context item R1."""
    if not record and not symptoms:
        return None
    parts = []
    if record:
        if record.get("age") is not None:
            parts.append(f"Age {record.get('age')}, {record.get('sex')}.")
        if record.get("history"):
            parts.append(f"History: {record['history']}.")
        if record.get("labs"):
            parts.append(f"Labs: {record['labs']}.")
    if symptoms:
        parts.append(f"Symptoms today: {symptoms.strip()}.")
    return {"label": "R1", "source_type": "patient_record",
            "source_ref": record.get("patient_id") if record else None,
            "text": " ".join(parts), "finding": None, "score": None}


def extractive(finding, items, rec):
    support = [e for e in items if e["finding"] == finding]
    claims = [{
        "text": f"Retrieved evidence most often points to {display(finding)} "
                f"({len(support)} of {len(items)} evidence items).",
        "cites": [e["label"] for e in support]}]
    for e in support[:2]:
        claims.append({"text": f"Reference case {e['source_ref']} was reported as: "
                               f"{e['impression'].rstrip('.')}.",
                       "cites": [e["label"]]})
    if rec:
        claims.append({"text": f"Patient context on file: {rec['text']}", "cites": ["R1"]})
    return claims


def _llm_prompt(finding, items, rec):
    lines = [f"[{e['label']}] {e['text']}" for e in items]
    if rec:
        lines.append(f"[R1] {rec['text']}")
    return ("You are assisting a clinician. Use ONLY the evidence below. Write 3 to 5 short "
            "sentences. Every sentence must end with citation labels in square brackets, "
            "for example [E1] or [E1, R1]. Do not state anything the evidence does not "
            "support. Do not give a treatment plan.\n\nEvidence:\n" + "\n".join(lines) +
            f"\n\nFinding most supported by the evidence: {display(finding)}.\nAnswer:")


def _call_ollama(prompt):
    r = requests.post(f"{config.OLLAMA_URL}/api/generate", timeout=config.OLLAMA_TIMEOUT,
                      json={"model": config.OLLAMA_MODEL, "prompt": prompt, "stream": False,
                            "options": {"temperature": 0.1, "num_predict": 300}})
    r.raise_for_status()
    return r.json()["response"]


def ollama_status():
    """Is the Ollama server running and is the model downloaded?"""
    try:
        r = requests.get(f"{config.OLLAMA_URL}/api/tags", timeout=3)
        names = [m.get("name", "") for m in r.json().get("models", [])]
        return {"reachable": True, "model_present": any(n.startswith(config.OLLAMA_MODEL) for n in names),
                "model": config.OLLAMA_MODEL}
    except Exception:
        return {"reachable": False, "model_present": False, "model": config.OLLAMA_MODEL}


def parse_claims(text):
    claims = []
    for s in re.split(r"(?<=[.!?\]])\s+(?=[A-Z])", text.strip()):
        cites = []
        for grp in CITE_RE.findall(s):
            cites += [c.strip() for c in grp.split(",")]
        claim = CITE_RE.sub("", s).strip()
        if claim:
            claims.append({"text": claim, "cites": cites})
    return claims


def ground_check(claims, valid_labels):
    """Keep only claims whose citations all exist in the evidence list."""
    ok = []
    for c in claims:
        if c["cites"] and all(x in valid_labels for x in c["cites"]):
            ok.append(c)
    return ok


def generate(finding, items, rec):
    valid = {e["label"] for e in items} | ({"R1"} if rec else set())
    if config.LLM_BACKEND == "ollama":
        try:
            claims = ground_check(parse_claims(_call_ollama(_llm_prompt(finding, items, rec))), valid)
            if len(claims) >= 2:
                return claims, "ollama"
        except Exception:
            pass                      # fall through to the safe extractive writer
    return ground_check(extractive(finding, items, rec), valid), "extractive"
