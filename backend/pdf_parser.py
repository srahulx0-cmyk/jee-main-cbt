import concurrent.futures
import json
import os
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import pymupdf as fitz
from PIL import Image

try:
    from google import genai
    from google.genai import types
    HAS_GENAI = True
except ImportError:
    HAS_GENAI = False


MODEL_CASCADE = [
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.7-flash",
    "gemini-2.5-flash-lite",
    "gemini-3.5-flash",
]

EXTRACTION_PROMPT = """You are an expert Indian competitive exam (JEE Main / JEE Advanced / WBJEE / NEET) PDF parser.
Analyze these exam paper page images (and any raw extracted text) and extract ALL real exam questions and any answer keys/solutions visible on these pages.

CRITICAL ACCURACY RULES:
1. Extract EVERY genuine numbered question visible on these pages. Do NOT invent, hallucinate, or fabricate questions.
2. Do NOT treat instructions, headers ("Section A", "Part I - Physics", "ROUGH WORK"), page numbers, or sub-bullets inside a question as separate questions.
3. Preserve exact mathematical and chemical expressions using LaTeX wrapped in `$...$` for inline math and `$$...$$` for display math (e.g., `$\\int_0^1 x^2\\,dx$`, `$\\text{H}_2\\text{SO}_4$`, `$\\vec{F} = m\\vec{a}$`). Do NOT use Markdown code blocks inside JSON strings.
4. Identify `subject`: `"Physics"`, `"Chemistry"`, `"Mathematics"`, or `"General"` based on section headers or question content.
5. Identify `type`: `"mcq"` (4 options A/B/C/D) or `"numerical"` (integer/decimal value with no options).
6. For `"mcq"`, populate `options` with keys `"A"`, `"B"`, `"C"`, `"D"`. Normalize `(1)/(2)/(3)/(4)` or `(a)/(b)/(c)/(d)` to `"A"`, `"B"`, `"C"`, `"D"`. Every option must be non-empty and faithful to the PDF.
7. If a question has a diagram, circuit, graph, geometric figure, or chemical structure on the page, provide `diagram_bbox` as `[ymin, xmin, ymax, xmax]` in normalized `0..1000` coordinates relative to that page image. Otherwise set `diagram_bbox` to `null`.
8. If an Answer Key or Solutions table appears on these pages, populate `answer_key` as a list of `{"question_number": int, "answer": str, "explanation": str}` items.
9. Set `page_number` to the 1-based page number shown in the `=== PAGE N ===` header.

Return ONLY valid JSON matching this schema:
{
  "exam_title_detected": "string or null",
  "questions": [
    {
      "number": 1,
      "subject": "Physics",
      "section": "Section A",
      "type": "mcq",
      "question_latex": "...",
      "options": {"A": "...", "B": "...", "C": "...", "D": "..."},
      "correct_answer": null,
      "explanation": null,
      "page_number": 1,
      "diagram_bbox": null
    }
  ],
  "answer_key": [
    {"question_number": 1, "answer": "A", "explanation": ""}
  ]
}
"""

SOLVER_PROMPT = """You are an expert JEE Main / JEE Advanced / WBJEE faculty in Physics, Chemistry, and Mathematics.
Solve each of the following exam questions accurately and carefully.

Rules:
1. For MCQ questions, verify your calculation against the given options A, B, C, D and return `correct_answer` as the exact single letter `"A"`, `"B"`, `"C"`, or `"D"`.
2. For Numerical questions, return `correct_answer` as a clean number string (e.g., `"42"` or `"2.5"`).
3. Write a clear, concise, accurate step-by-step `explanation` using `$...$` LaTeX for equations so a student can easily understand why that option is correct.
4. Return ONLY valid JSON:
{
  "solutions": [
    {
      "number": 1,
      "correct_answer": "B",
      "explanation": "..."
    }
  ]
}
"""


def _make_client(api_key: str) -> Any:
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=60000),
    )


def _safe_json_loads(raw: str) -> Dict[str, Any]:
    """Parse JSON safely, repairing unescaped LaTeX backslashes if needed."""
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        # Repair single backslashes before non-JSON-escape chars (e.g. \frac, \theta, \vec)
        repaired = re.sub(r'\\(?!["\\/bfnrtu])', r'\\\\', raw)
        return json.loads(repaired)


def _generate_json_with_resilience(
    client: Any,
    contents: List[Any],
    temperature: float = 0.1,
) -> Dict[str, Any]:
    """Call Gemini with model cascade + strict 60s timeout + JSON repair."""
    last_err: Optional[Exception] = None
    for model_name in MODEL_CASCADE:
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=contents,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=temperature,
                ),
            )
            raw = (response.text or "").strip()
            if not raw:
                raise ValueError("Empty JSON response from model.")
            return _safe_json_loads(raw)
        except Exception as exc:
            last_err = exc
            err_str = str(exc)
            print(f"[pdf_parser] {model_name} error: {err_str[:160]}", flush=True)
            if "503" in err_str or "429" in err_str or "UNAVAILABLE" in err_str:
                time.sleep(0.8)
    raise RuntimeError(f"All Gemini models failed: {last_err}")


def render_pdf_pages(pdf_path: Path, pages_dir: Path, dpi: int = 150) -> List[Dict[str, Any]]:
    """Render every PDF page to PNG and extract raw text."""
    pages_dir.mkdir(parents=True, exist_ok=True)
    try:
        doc = fitz.open(str(pdf_path))
    except Exception as exc:
        raise ValueError(f"Could not open PDF file (it may be corrupted or invalid): {exc}") from exc

    if doc.needs_pass:
        doc.close()
        raise ValueError("This PDF is password-protected. Please upload an unlocked PDF.")

    if len(doc) == 0:
        doc.close()
        raise ValueError("This PDF has 0 pages.")

    pages_info: List[Dict[str, Any]] = []
    zoom = dpi / 72.0
    mat = fitz.Matrix(zoom, zoom)

    for idx, page in enumerate(doc):
        page_num = idx + 1
        pix = page.get_pixmap(matrix=mat, alpha=False)
        img_path = pages_dir / f"page_{page_num}.png"
        pix.save(str(img_path))
        text = page.get_text("text") or ""
        pages_info.append({
            "page_number": page_num,
            "image_path": img_path,
            "text": text.strip(),
            "width": pix.width,
            "height": pix.height,
        })

    doc.close()
    return pages_info


def _crop_diagram(page_img_path: Path, bbox: List[float], out_path: Path) -> bool:
    """Crop [ymin, xmin, ymax, xmax] (0..1000) from page image and save."""
    if not bbox or len(bbox) != 4:
        return False
    try:
        ymin, xmin, ymax, xmax = [float(v) for v in bbox]
    except (TypeError, ValueError):
        return False
    if ymax <= ymin or xmax <= xmin:
        return False
    if (ymax - ymin) < 15 or (xmax - xmin) < 15:
        return False

    with Image.open(page_img_path) as img:
        w, h = img.size
        pad_x = int(w * 0.012)
        pad_y = int(h * 0.012)
        left = max(0, int((xmin / 1000.0) * w) - pad_x)
        top = max(0, int((ymin / 1000.0) * h) - pad_y)
        right = min(w, int((xmax / 1000.0) * w) + pad_x)
        bottom = min(h, int((ymax / 1000.0) * h) + pad_y)

        if right - left < 24 or bottom - top < 24:
            return False

        cropped = img.crop((left, top, right, bottom))
        out_path.parent.mkdir(parents=True, exist_ok=True)
        cropped.save(str(out_path))
        return True


def _is_valid_question(q: Dict[str, Any]) -> bool:
    """Reject false/garbage questions (headers, rough work, empty stubs)."""
    q_num = q.get("number")
    if q_num is None:
        return False
    try:
        num = int(q_num)
    except (TypeError, ValueError):
        return False
    if num < 1 or num > 400:
        return False

    stem = str(q.get("question_latex") or "").strip()
    if len(stem) < 8:
        return False

    noise_phrases = [
        "space for rough work",
        "general instructions",
        "end of question paper",
        "all the best",
    ]
    lower_stem = stem.lower()
    if any(p in lower_stem for p in noise_phrases) and len(stem) < 80:
        return False

    q_type = str(q.get("type") or "mcq").lower()
    if q_type == "mcq":
        opts = q.get("options") or {}
        valid_opts = [v for v in opts.values() if isinstance(v, str) and v.strip()]
        if len(valid_opts) < 2:
            return False

    return True


def _fallback_regex_parse(pages_info: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Local fallback parser when Gemini API is unavailable."""
    questions: List[Dict[str, Any]] = []
    pattern = re.compile(
        r"(?:^|\n)\s*(?:Q\.?\s*)?(\d{1,3})[\.\)]\s+(.*?)(?=(?:\n\s*(?:Q\.?\s*)?\d{1,3}[\.\)]\s+)|\Z)",
        re.DOTALL,
    )
    for p in pages_info:
        text = p["text"]
        if not text:
            continue
        for match in pattern.finditer(text):
            q_num = int(match.group(1))
            body = match.group(2).strip()
            if len(body) < 12:
                continue
            opt_match = re.findall(r"(?:^|\n|\s)\(?([A-Da-d1-4])\)[\.\)]\s*([^\n]+)", body)
            options: Dict[str, str] = {}
            q_type = "numerical"
            q_text = body
            if len(opt_match) >= 2:
                q_type = "mcq"
                map_key = {"1": "A", "2": "B", "3": "C", "4": "D"}
                for k, v in opt_match[:4]:
                    norm_k = map_key.get(k, k.upper())
                    options[norm_k] = v.strip()
                first_opt_idx = body.find(opt_match[0][1])
                if first_opt_idx > 0:
                    q_text = body[: max(0, first_opt_idx - 4)].strip()

            cand = {
                "number": q_num,
                "subject": "General",
                "section": "Section A" if q_type == "mcq" else "Section B",
                "type": q_type,
                "question_latex": q_text,
                "options": options,
                "correct_answer": None,
                "explanation": None,
                "page_number": p["page_number"],
                "diagram_bbox": None,
            }
            if _is_valid_question(cand):
                questions.append(cand)

    return {"exam_title_detected": None, "questions": questions, "answer_key": []}


def _solve_missing_answers(
    client: Any,
    questions: List[Dict[str, Any]],
    progress_callback=None,
) -> None:
    """Solve any questions missing correct_answer or explanation using Gemini."""
    to_solve = [
        q for q in questions
        if not q.get("correct_answer") or not q.get("explanation")
    ]
    if not to_solve:
        return

    chunk_size = 5
    chunks = [to_solve[i : i + chunk_size] for i in range(0, len(to_solve), chunk_size)]

    def solve_chunk(chunk: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        payload = [
            {
                "number": q["number"],
                "subject": q["subject"],
                "type": q["type"],
                "question": q["question_latex"],
                "options": q.get("options", {}),
                "known_answer": q.get("correct_answer"),
            }
            for q in chunk
        ]
        contents = [
            SOLVER_PROMPT,
            "Questions to solve:\n" + json.dumps(payload, ensure_ascii=False),
        ]
        res = _generate_json_with_resilience(client, contents, temperature=0.1)
        return res.get("solutions") or []

    solved_map: Dict[int, Dict[str, str]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
        future_to_idx = {executor.submit(solve_chunk, ch): i for i, ch in enumerate(chunks)}
        done_count = 0
        for fut in concurrent.futures.as_completed(future_to_idx):
            done_count += 1
            if progress_callback:
                pct = 75 + int((done_count / max(1, len(chunks))) * 15)
                progress_callback(
                    "solving",
                    f"Verifying answers & generating step-by-step solutions ({done_count}/{len(chunks)})...",
                    pct,
                )
            try:
                sols = fut.result()
                for s in sols:
                    num = s.get("number")
                    if num is not None:
                        solved_map[int(num)] = {
                            "correct_answer": str(s.get("correct_answer") or "").strip(),
                            "explanation": str(s.get("explanation") or "").strip(),
                        }
            except Exception as exc:
                print(f"[pdf_parser] Solver chunk error: {exc}")

    for q in questions:
        num = q["number"]
        if num in solved_map:
            sol = solved_map[num]
            if not q.get("correct_answer") and sol["correct_answer"]:
                q["correct_answer"] = sol["correct_answer"]
                q["answer_source"] = "ai_solved"
            if not q.get("explanation") and sol["explanation"]:
                q["explanation"] = sol["explanation"]


def solve_questions_list(questions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Public helper to solve any questions missing correct_answer or explanation."""
    api_key = os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")
    if not HAS_GENAI or not api_key:
        raise RuntimeError("Gemini API key is not configured.")
    client = _make_client(api_key)
    _solve_missing_answers(client, questions)
    return questions


def parse_pdf_to_cbt(
    pdf_path: Path,
    job_dir: Path,
    job_id: str,
    batch_size: int = 1,
    language: str = "english",
    progress_callback=None,
) -> Dict[str, Any]:
    """
    Parse any PDF (text or scanned) into a validated, solved JEE Main CBT JSON.
    """
    pages_dir = job_dir / "pages"
    diagrams_dir = job_dir / "diagrams"

    if progress_callback:
        progress_callback("rendering", "Rendering PDF pages to high-resolution images...", 10)

    pages_info = render_pdf_pages(pdf_path, pages_dir, dpi=150)
    total_pages = len(pages_info)

    api_key = os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")
    all_questions: Dict[int, Dict[str, Any]] = {}
    answer_key_map: Dict[int, Dict[str, str]] = {}
    detected_title: Optional[str] = None
    parser_used = "gemini-vision-cascade"

    if HAS_GENAI and api_key:
        client = _make_client(api_key)
        batches = [pages_info[i : i + batch_size] for i in range(0, total_pages, batch_size)]

        lang_rule = ""
        if language.lower() == "english":
            lang_rule = "\nLANGUAGE RULE: If the paper is bilingual (English + Hindi), extract ONLY the English text for every question and option. Completely ignore Hindi text."
        elif language.lower() == "hindi":
            lang_rule = "\nLANGUAGE RULE: If the paper is bilingual (English + Hindi), extract ONLY the Hindi (Devanagari) text for every question and option. Completely ignore English text."

        def process_batch(b_idx: int, batch: List[Dict[str, Any]], extra_hint: str = "") -> Dict[str, Any]:
            contents: List[Any] = [EXTRACTION_PROMPT + lang_rule + extra_hint]
            opened_imgs: List[Image.Image] = []
            try:
                for p in batch:
                    hint = p["text"][:3000] if p["text"] else "[Scanned image page — read EVERY column and EVERY numbered question directly from image]"
                    contents.append(f"\n=== PAGE {p['page_number']} ===\nRaw text hint:\n{hint}")
                    img = Image.open(p["image_path"])
                    opened_imgs.append(img)
                    contents.append(img)
                return _generate_json_with_resilience(client, contents, temperature=0.1)
            finally:
                for img in opened_imgs:
                    img.close()

        completed_batches = 0
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
            futures = {
                executor.submit(process_batch, i, b): (i, b)
                for i, b in enumerate(batches)
            }
            for fut in concurrent.futures.as_completed(futures):
                b_idx, batch = futures[fut]
                completed_batches += 1
                pct = 15 + int((completed_batches / max(1, len(batches))) * 50)
                if progress_callback:
                    progress_callback(
                        "parsing",
                        f"AI Vision extracting page {completed_batches}/{len(batches)}...",
                        pct,
                    )
                try:
                    parsed = fut.result()
                except Exception as exc:
                    print(f"[pdf_parser] Batch {b_idx+1} failed across all models: {exc}", flush=True)
                    parsed = _fallback_regex_parse(batch)

                if not detected_title and parsed.get("exam_title_detected"):
                    detected_title = parsed["exam_title_detected"]

                for ak in parsed.get("answer_key") or []:
                    q_num = ak.get("question_number")
                    ans = ak.get("answer")
                    if q_num is not None and ans is not None:
                        answer_key_map[int(q_num)] = {
                            "answer": str(ans).strip(),
                            "explanation": str(ak.get("explanation") or "").strip(),
                        }

                for q in parsed.get("questions") or []:
                    if not _is_valid_question(q):
                        continue
                    q_num = int(q["number"])
                    existing = all_questions.get(q_num)
                    if existing and len(existing.get("question_latex", "")) >= len(q.get("question_latex", "")):
                        if not existing.get("correct_answer") and q.get("correct_answer"):
                            existing["correct_answer"] = q["correct_answer"]
                        continue
                    all_questions[q_num] = q

        # Gap Recovery Pass: detect missing question numbers between extracted questions and re-scan those pages
        if all_questions:
            sorted_nums = sorted(all_questions.keys())
            missing_pages: Dict[int, List[int]] = {}
            for idx_n in range(len(sorted_nums) - 1):
                a, b = sorted_nums[idx_n], sorted_nums[idx_n + 1]
                if 1 < (b - a) <= 12:
                    p_start = int(all_questions[a].get("page_number") or 1)
                    p_end = int(all_questions[b].get("page_number") or p_start)
                    for pg in range(max(1, p_start), min(total_pages, p_end) + 1):
                        missing_pages.setdefault(pg, []).extend(range(a + 1, b))

            if missing_pages:
                if progress_callback:
                    progress_callback(
                        "parsing",
                        f"Recovering {sum(len(set(v)) for v in missing_pages.values())} skipped questions...",
                        68,
                    )
                page_by_num = {p["page_number"]: p for p in pages_info}
                for pg, miss_nums in missing_pages.items():
                    if pg not in page_by_num:
                        continue
                    uniq_miss = sorted(set(miss_nums))
                    hint = (
                        f"\nRECOVERY PASS: Earlier extraction missed question numbers {uniq_miss} on this page. "
                        f"Carefully inspect ALL columns (left & right) and extract these missing questions."
                    )
                    try:
                        rec = process_batch(pg - 1, [page_by_num[pg]], extra_hint=hint)
                        for q in rec.get("questions") or []:
                            if _is_valid_question(q):
                                q_num = int(q["number"])
                                if q_num not in all_questions:
                                    all_questions[q_num] = q
                    except Exception as exc:
                        print(f"[pdf_parser] Recovery pass page {pg} failed: {exc}", flush=True)
    else:
        parser_used = "local-regex"
        if progress_callback:
            progress_callback("parsing", "Parsing PDF text locally...", 55)
        fallback = _fallback_regex_parse(pages_info)
        for q in fallback["questions"]:
            all_questions[q["number"]] = q

    if not all_questions:
        fallback = _fallback_regex_parse(pages_info)
        for q in fallback["questions"]:
            all_questions[q["number"]] = q

    if not all_questions:
        raise ValueError(
            "No valid questions could be extracted from this PDF. Please check that the PDF contains readable exam questions."
        )

    # Merge PDF answer key & normalize
    page_lookup = {p["page_number"]: p for p in pages_info}
    ordered_questions: List[Dict[str, Any]] = []

    for q_num in sorted(all_questions.keys()):
        q = all_questions[q_num]
        q["number"] = int(q["number"])
        if q.get("correct_answer"):
            q["answer_source"] = "pdf_key"
        else:
            q["answer_source"] = None

        if q_num in answer_key_map:
            if not q.get("correct_answer"):
                q["correct_answer"] = answer_key_map[q_num]["answer"]
                q["answer_source"] = "pdf_key"
            if not q.get("explanation") and answer_key_map[q_num]["explanation"]:
                q["explanation"] = answer_key_map[q_num]["explanation"]

        subj = str(q.get("subject") or "General").strip().title()
        if subj.startswith("Phys"):
            subj = "Physics"
        elif subj.startswith("Chem"):
            subj = "Chemistry"
        elif subj.startswith("Math"):
            subj = "Mathematics"
        q["subject"] = subj

        q_type = "numerical" if str(q.get("type", "")).lower() == "numerical" else "mcq"
        q["type"] = q_type
        if q_type == "mcq" and not isinstance(q.get("options"), dict):
            q["options"] = {}

        q["diagram_url"] = None
        bbox = q.get("diagram_bbox")
        p_num = int(q.get("page_number") or 1)
        if bbox and p_num in page_lookup:
            diag_path = diagrams_dir / f"q_{q_num}.png"
            if _crop_diagram(page_lookup[p_num]["image_path"], bbox, diag_path):
                q["diagram_url"] = f"/api/assets/{job_id}/diagrams/q_{q_num}.png"

        q["page_image_url"] = f"/api/assets/{job_id}/pages/page_{p_num}.png"
        ordered_questions.append(q)

    # AI Solver pass for any questions missing an answer or step-by-step solution
    if HAS_GENAI and api_key:
        client = _make_client(api_key)
        _solve_missing_answers(client, ordered_questions, progress_callback=progress_callback)

    if progress_callback:
        progress_callback("diagrams", "Finalizing CBT exam paper...", 95)

    present_subjects = {q["subject"] for q in ordered_questions}
    standard_order = ["Physics", "Chemistry", "Mathematics", "General"]
    subjects = [s for s in standard_order if s in present_subjects]
    for s in sorted(present_subjects):
        if s not in subjects:
            subjects.append(s)

    return {
        "job_id": job_id,
        "exam_title": detected_title or "JEE Main Mock Test (CBT)",
        "total_pages": total_pages,
        "total_questions": len(ordered_questions),
        "subjects": subjects,
        "parser_used": parser_used,
        "has_answer_key": any(q.get("correct_answer") for q in ordered_questions),
        "questions": ordered_questions,
    }
