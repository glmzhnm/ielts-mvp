"""Оценка мока из папки с аудиофайлами — без фронта и БД.

Использование:
    uv run python scripts/score_folder.py путь/к/папке [--out report.json]

Файлы называй p<часть>_<номер>.<ext>: p1_1.wav, p1_2.wav, p2_1.wav, p3_1.wav ... (wav/webm/mp3/m4a/ogg).
Тексты вопросов (необязательно) — questions.json в той же папке: {"p1_1": "Where is your hometown?", ...}.
Провайдеры берутся из .env, как в воркере (нет ключей — моки).
"""

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.scoring.pipeline import AnswerInput, score_answers  # noqa: E402

AUDIO_EXT = {".wav", ".webm", ".mp3", ".m4a", ".ogg", ".mp4"}
NAME_RE = re.compile(r"^p([123])_(\d+)", re.I)


def load_answers(folder: Path) -> list[AnswerInput]:
    qfile = folder / "questions.json"
    questions = json.loads(qfile.read_text(encoding="utf-8")) if qfile.exists() else {}
    out = []
    files = sorted(f for f in folder.iterdir() if f.suffix.lower() in AUDIO_EXT)
    for i, f in enumerate(files, start=1):
        m = NAME_RE.match(f.stem)
        part, order = (int(m.group(1)), int(m.group(2))) if m else (1, i)
        key = f"p{part}_{order}"
        out.append(
            AnswerInput(
                part=part,
                order=order,
                question=questions.get(key, f"(question {key})"),
                audio=f.read_bytes(),
                filename=f.name,
            )  # fmt: skip
        )
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("folder", type=Path)
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()
    answers = load_answers(args.folder)
    if not answers:
        sys.exit(f"no audio files in {args.folder}")
    print(f"Scoring {len(answers)} answers from {args.folder} ...")
    res = score_answers(answers)
    print(f"\nmodel: {res.model_version}")
    for k, v in res.bands.items():
        print(f"  {k:<14} {v}")
    print(f"  {'OVERALL':<14} {res.overall}")
    m = res.report["metrics"]
    print(
        f"\nwpm={m['wpm']} pauses>0.5s={m['pauses_05']} fillers={m['fillers']} mtld={m['mtld']} b2+={m['b2plus_ratio']}"
    )
    for i, p in enumerate(res.report["priorities"], 1):
        print(f"{i}. {p['title']}")
    out = args.out or args.folder / "report.json"
    out.write_text(
        json.dumps(
            {"bands": res.bands, "overall": res.overall, "report": res.report, "features": res.features},
            ensure_ascii=False,
            indent=2,
        ),  # fmt: skip
        encoding="utf-8",
    )
    print(f"\nfull report: {out}")


if __name__ == "__main__":
    main()
