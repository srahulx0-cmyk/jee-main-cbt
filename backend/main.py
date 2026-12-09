import json
import os
import shutil
import subprocess
import threading
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from pdf_parser import parse_pdf_to_cbt, solve_questions_list

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOADS_DIR = BASE_DIR / "uploads"
RENDERS_DIR = BASE_DIR / "renders"
REMOTION_DIR = BASE_DIR / "remotion"
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
SAMPLE_PDF_PATH = Path(r"d:\extract file\WBJEE_2027_Predicted_Mock_Paper_PC.pdf")

UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
RENDERS_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="JEE Main CBT Generator API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory job registry
JOBS: Dict[str, Dict[str, Any]] = {}
JOBS_LOCK = threading.Lock()


def _update_job(job_id: str, **kwargs: Any) -> None:
    with JOBS_LOCK:
        if job_id in JOBS:
            JOBS[job_id].update(kwargs)


def _run_parse_job(
    job_id: str,
    pdf_path: Path,
    job_dir: Path,
    custom_title: Optional[str] = None,
    language: str = "english",
) -> None:
    try:
        def on_progress(stage: str, message: str, progress: int) -> None:
            _update_job(job_id, status="processing", stage=stage, message=message, progress=progress)

        result = parse_pdf_to_cbt(
            pdf_path=pdf_path,
            job_dir=job_dir,
            job_id=job_id,
            batch_size=1,
            language=language,
            progress_callback=on_progress,
        )
        if custom_title:
            result["exam_title"] = custom_title

        # Save parsed JSON to disk for caching
        with open(job_dir / "parsed.json", "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)

        _update_job(
            job_id,
            status="completed",
            stage="done",
            message=f"Extracted {result['total_questions']} questions across {result['total_pages']} pages.",
            progress=100,
            result=result,
        )
    except Exception as exc:
        _update_job(
            job_id,
            status="failed",
            stage="error",
            message=str(exc),
            progress=0,
        )


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "sample_available": SAMPLE_PDF_PATH.exists(),
        "remotion_ready": (REMOTION_DIR / "node_modules").exists(),
    }


@app.post("/api/upload-pdf")
async def upload_pdf(
    file: UploadFile = File(...),
    language: str = Form("english"),
) -> Dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a valid .pdf file.")

    job_id = uuid.uuid4().hex[:12]
    job_dir = UPLOADS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    pdf_path = job_dir / "paper.pdf"

    with open(pdf_path, "wb") as out:
        shutil.copyfileobj(file.file, out)

    clean_title = Path(file.filename).stem.replace("_", " ").replace("-", " ")

    with JOBS_LOCK:
        JOBS[job_id] = {
            "job_id": job_id,
            "status": "processing",
            "stage": "queued",
            "message": "PDF uploaded. Starting extraction...",
            "progress": 5,
            "filename": file.filename,
            "result": None,
        }

    thread = threading.Thread(
        target=_run_parse_job,
        args=(job_id, pdf_path, job_dir, clean_title, language),
        daemon=True,
    )
    thread.start()

    return {"job_id": job_id, "status": "processing"}


@app.post("/api/load-sample")
def load_sample() -> Dict[str, Any]:
    if not SAMPLE_PDF_PATH.exists():
        raise HTTPException(status_code=404, detail="Sample PDF not found in workspace.")

    job_id = "sample_wbjee_2027"
    job_dir = UPLOADS_DIR / job_id
    parsed_cache = job_dir / "parsed.json"

    if parsed_cache.exists():
        with open(parsed_cache, "r", encoding="utf-8") as f:
            result = json.load(f)
        if result.get("total_questions", 0) > 0:
            with JOBS_LOCK:
                JOBS[job_id] = {
                    "job_id": job_id,
                    "status": "completed",
                    "stage": "done",
                    "message": f"Loaded cached sample ({result['total_questions']} questions).",
                    "progress": 100,
                    "filename": SAMPLE_PDF_PATH.name,
                    "result": result,
                }
            return {"job_id": job_id, "status": "completed"}

    job_dir.mkdir(parents=True, exist_ok=True)
    pdf_path = job_dir / "paper.pdf"
    shutil.copy2(SAMPLE_PDF_PATH, pdf_path)

    with JOBS_LOCK:
        JOBS[job_id] = {
            "job_id": job_id,
            "status": "processing",
            "stage": "queued",
            "message": "Loading sample paper...",
            "progress": 5,
            "filename": SAMPLE_PDF_PATH.name,
            "result": None,
        }

    thread = threading.Thread(
        target=_run_parse_job,
        args=(job_id, pdf_path, job_dir, "WBJEE / JEE Predicted Mock Paper"),
        daemon=True,
    )
    thread.start()
    return {"job_id": job_id, "status": "processing"}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str) -> Dict[str, Any]:
    with JOBS_LOCK:
        job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job


class SolveQuestionsRequest(BaseModel):
    questions: List[Dict[str, Any]]


@app.post("/api/solve-missing")
def solve_missing(req: SolveQuestionsRequest) -> Dict[str, Any]:
    try:
        updated = solve_questions_list(req.questions)
        return {"questions": updated}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


class SubjectStat(BaseModel):
    subject: str
    score: float
    maxScore: float
    correct: int
    incorrect: int
    unattempted: int
    total: int


class ScorecardRequest(BaseModel):
    candidateName: str
    rollNumber: str
    examTitle: str
    score: float
    maxScore: float
    accuracy: float
    correct: int
    incorrect: int
    unattempted: int
    markedForReview: int
    totalQuestions: int
    timeTakenSeconds: int
    subjectStats: List[SubjectStat]


@app.post("/api/render-scorecard")
def render_scorecard(req: ScorecardRequest) -> Dict[str, Any]:
    if not (REMOTION_DIR / "node_modules").exists():
        raise HTTPException(
            status_code=503,
            detail="Remotion dependencies are still installing or missing.",
        )

    render_id = uuid.uuid4().hex[:10]
    props_path = RENDERS_DIR / f"props_{render_id}.json"
    out_mp4 = RENDERS_DIR / f"scorecard_{render_id}.mp4"

    with open(props_path, "w", encoding="utf-8") as f:
        json.dump(req.model_dump(), f, ensure_ascii=False)

    cmd = [
        "npx.cmd" if os.name == "nt" else "npx",
        "remotion",
        "render",
        "src/index.ts",
        "Scorecard",
        str(out_mp4),
        f"--props={props_path}",
    ]

    try:
        proc = subprocess.run(
            cmd,
            cwd=str(REMOTION_DIR),
            capture_output=True,
            text=True,
            timeout=180,
        )
        if proc.returncode != 0 or not out_mp4.exists():
            raise HTTPException(
                status_code=500,
                detail=f"Remotion render failed: {proc.stderr[-800:] or proc.stdout[-800:]}",
            )
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="Remotion render timed out.")

    return {
        "render_id": render_id,
        "video_url": f"/api/renders/scorecard_{render_id}.mp4",
    }


app.mount("/api/assets", StaticFiles(directory=str(UPLOADS_DIR)), name="assets")
app.mount("/api/renders", StaticFiles(directory=str(RENDERS_DIR)), name="renders")

if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
