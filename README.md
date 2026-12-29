# Multimodal Healthcare Decision Support System

Chest X-ray and clinical text retrieval (BiomedCLIP + FAISS) with cited suggestions, patient
management and medical history. Data: Open-I Indiana University chest X-rays and reports.

> Research prototype. Decision support only, not for diagnosis or real patient care.

## Implementation steps (Windows Command Prompt)

1. Install Python 3.10 or newer (tick "Add Python to PATH").
2. From https://openi.nlm.nih.gov/faq#collection download `NLMCXR_png.tgz` (about 1.4 GB)
   and `NLMCXR_reports.tgz`. Leave both in your Downloads folder.
   If that site is down, instead download the Kaggle copy as `archive.zip` from
   https://www.kaggle.com/datasets/raddar/chest-xrays-indiana-university (free account).
3. Unzip this project and open Command Prompt in the `mmhealth` folder.
4. Create the environment and install:

       python -m venv .venv
       .venv\Scripts\activate
       pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
       pip install -r requirements.txt

5. Load the data, create your accounts and build the indexes (needs internet the first time):

       python scripts\setup_real.py

6. Start: `uvicorn backend.main:app --port 8000`, then open http://127.0.0.1:8000
7. Sign in as your doctor account. On **Patients**, register a record.
8. Click **Analyse an X-ray** and upload a file from `data\test_images`. Its report and
   indication are listed in `data\test_cases.csv`. These cases are not used for retrieval.
9. Add visits, record your decision and view the timeline.

Next time: `.venv\Scripts\activate`, then step 6.
On Mac/Linux use `python3`, `source .venv/bin/activate`, forward slashes, and plain `pip install torch torchvision`.

## Evaluation (before quoting any result)

    python scripts\tune_and_test.py
    python scripts\tune_and_test.py --final 0.80

The first command shows thresholds on the development split; replace 0.80 with your choice,
and set it with `set EVIDENCE_THRESHOLD=0.80` before starting the app.

## Optional: Ollama

Install from https://ollama.com, run `ollama pull llama3.1:8b`, then `set LLM_BACKEND=ollama`.

## Limitations

- Finding labels come from keyword rules on the reports and can be wrong.
- Only four findings: normal, pneumonia, pleural effusion, cardiomegaly.
- Open-I has no patient names, age, sex or lab results. You enter patient records yourself.
- Anyone can register or reset a password if they know a username. Run it on your own computer only.
- PNG/JPEG uploads are not checked for being chest X-rays.
