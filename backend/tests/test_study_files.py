import csv
import hashlib
import subprocess
import sys

from app.study_files import (
    ALL_DASHBOARDS,
    STUDY_DIR,
    STUDY_DASHBOARDS,
    complexity_profile,
    load_config,
    validate_all,
)

REPO = STUDY_DIR.parent


def test_all_study_files_valid():
    assert validate_all() == []


def test_paired_dashboards_have_identical_complexity():
    for level in ["low", "med", "high"]:
        assert complexity_profile(load_config(f"{level}_a")) == complexity_profile(load_config(f"{level}_b"))


def test_plan_complexity_table():
    p = {d: complexity_profile(load_config(d)) for d in STUDY_DASHBOARDS}
    assert p["low_a"]["crossFilterCharts"] == 1 and p["low_a"]["hiddenTooltipCharts"] == 0
    assert p["med_a"]["crossFilterCharts"] == 3 and p["med_a"]["hiddenTooltipCharts"] > 0
    assert p["med_a"]["drilldownCharts"] == 0
    assert p["high_a"]["crossFilterCharts"] > p["high_a"]["charts"] / 2
    assert p["high_a"]["drilldownCharts"] == 2


def test_descriptions_contain_no_task_answers():
    """Rule 4: help content never contains task answers (numbers or names)."""
    with open(STUDY_DIR / "answer_key" / "answer_key.csv", encoding="utf-8") as f:
        answers = [r["correctAnswer"] for r in csv.DictReader(f) if not r["correctAnswer"].startswith("{")]
    numeric = [a for a in answers if a.isdigit()]
    names = [a for a in answers if " " in a and not a.isdigit()]  # person names
    for d in ALL_DASHBOARDS:
        text = (STUDY_DIR / "descriptions" / f"{d}.description.json").read_text(encoding="utf-8")
        for a in numeric + names:
            assert a not in text, f"{d} description contains answer '{a}'"


def _hash_data() -> dict:
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (STUDY_DIR / "data").glob("*.json")}


def test_generator_is_deterministic():
    before = _hash_data()
    subprocess.run([sys.executable, str(REPO / "scripts" / "generate_data.py"), "--seed", "42"], check=True, capture_output=True)
    assert _hash_data() == before, "committed data differs from a fresh --seed 42 run"


def test_answer_key_has_24_study_answers():
    result = subprocess.run([sys.executable, str(REPO / "scripts" / "compute_answer_key.py")], capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    with open(STUDY_DIR / "answer_key" / "answer_key.csv", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if not r["taskId"].startswith("practice")]
    assert len(rows) == 24


def test_descriptions_name_every_record_list_column():
    """The AI only knows what the description says, so a list's columns must be named there."""
    import json

    for d in ALL_DASHBOARDS:
        config = json.loads((STUDY_DIR / "dashboards" / f"{d}.config.json").read_text(encoding="utf-8"))
        description = json.loads((STUDY_DIR / "descriptions" / f"{d}.description.json").read_text(encoding="utf-8"))
        elements = {e["elementId"]: e for e in description["elements"]}
        for chart in config["charts"]:
            interactions = chart.get("interactions") or {}
            columns = [*((interactions.get("drilldown") or {}).get("recordColumns") or []),
                       *((interactions.get("showRecords") or {}).get("recordColumns") or [])]
            text = (elements[chart["id"]]["shows"] + " " + elements[chart["id"]]["howToUse"]).lower()
            for column in columns:
                assert column["label"].lower() in text, f"{d}/{chart['id']}: column {column['label']} not described"
