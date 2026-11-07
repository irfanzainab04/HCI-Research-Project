"""Generate the fictional datasets for every study dashboard.

Usage (from the repo root):
    python scripts/generate_data.py --seed 42

Writes study/data/<dashboardId>.json. The same seed always produces
byte-identical files. Each dataset has a few deliberate patterns so that every
task has exactly one clear answer (checked by compute_answer_key.py).

All names, places and numbers are invented.
"""
from __future__ import annotations

import argparse
import calendar
import json
from datetime import date
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parent.parent
OUT_DIR = REPO / "study" / "data"
YEAR = 2026

# Fixed index per dashboard so each one gets its own random stream.
# Adding a dashboard later never changes the others.
DASHBOARD_INDEX = {
    "practice": 0,
    "low_a": 1,
    "low_b": 2,
    "med_a": 3,
    "med_b": 4,
    "high_a": 5,
    "high_b": 6,
}

FIRST_NAMES = [
    "Amira", "Ben", "Chloe", "Daniel", "Elif", "Farid", "Grace", "Hamza",
    "Ines", "Jonas", "Keiko", "Liam", "Maya", "Noah", "Olga", "Priya",
    "Quinn", "Rosa", "Samir", "Tara", "Umar", "Vera", "Wen", "Yusuf", "Zara",
]
LAST_NAMES = [
    "Abbott", "Brenner", "Castillo", "Dalton", "Eriksen", "Fischer", "Garza",
    "Holloway", "Iqbal", "Jansen", "Kowalski", "Lindqvist", "Moreau", "Nakamura",
    "Okafor", "Petrov", "Quintero", "Rahman", "Sorensen", "Tanaka",
]


# ---------------------------------------------------------------- helpers
class Gen:
    def __init__(self, seed: int, dashboard_id: str):
        self.rng = np.random.default_rng([seed, DASHBOARD_INDEX[dashboard_id]])

    def pick(self, values: list[str], weights: list[float]) -> str:
        p = np.asarray(weights, dtype=float)
        return values[int(self.rng.choice(len(values), p=p / p.sum()))]

    def date_in_year(self, month_weights: list[float]) -> date:
        month = int(self.rng.choice(12, p=np.asarray(month_weights) / sum(month_weights))) + 1
        day = int(self.rng.integers(1, calendar.monthrange(YEAR, month)[1] + 1))
        return date(YEAR, month, day)

    def name(self) -> str:
        return f"{self.pick(FIRST_NAMES, [1] * len(FIRST_NAMES))} {self.pick(LAST_NAMES, [1] * len(LAST_NAMES))}"

    def money(self, base: float, spread: float) -> int:
        return int(round(max(base * 0.3, self.rng.normal(base, spread))))


def finish(rows: list[dict], date_field: str, id_field: str, id_prefix: str) -> list[dict]:
    """Sort by date, add the month column and sequential IDs (id comes first)."""
    rows.sort(key=lambda r: r[date_field])
    out = []
    for i, r in enumerate(rows, start=1):
        d: date = r[date_field]
        row = {id_field: f"{id_prefix}-{i:05d}"}
        row.update(r)
        row[date_field] = d.isoformat()
        row["month"] = f"{d.year}-{d.month:02d}"
        out.append(row)
    return out


# ---------------------------------------------------------------- dashboards
def practice(g: Gen) -> list[dict]:
    """Campus bike rentals (practice only)."""
    stations = ["Library", "Main Gate", "Sports Centre", "Student Union", "Science Park"]
    months = [4, 4, 6, 8, 10, 11, 11, 9, 9, 8, 6, 4]
    rows = []
    for _ in range(400):
        rows.append({
            "started_at": g.date_in_year(months),
            "station": g.pick(stations, [30, 22, 18, 17, 13]),
            "bike_type": g.pick(["Standard", "Electric"], [65, 35]),
            "duration_min": int(g.rng.integers(5, 61)),
        })
    return finish(rows, "started_at", "rental_id", "RNT")


def low_a(g: Gen) -> list[dict]:
    """Library book loans. Patterns: Fiction top overall but Science top at
    Central; October is the busiest month."""
    genres = ["Fiction", "Science", "History", "Children", "Biography"]
    months = [7, 8, 8, 8, 7, 6, 5, 7, 10, 15, 11, 9]
    rows = []
    for _ in range(800):
        branch = g.pick(["Central", "Riverside", "Hillcrest"], [45, 30, 25])
        gw = [22, 34, 16, 15, 13] if branch == "Central" else [38, 12, 15, 23, 12]
        rows.append({
            "loaned_at": g.date_in_year(months),
            "branch": branch,
            "genre": g.pick(genres, gw),
            "member_type": g.pick(["Student", "Staff", "Public"], [55, 20, 25]),
            "days_borrowed": int(g.rng.integers(3, 29)),
        })
    return finish(rows, "loaned_at", "loan_id", "LN")


def low_b(g: Gen) -> list[dict]:
    """Cafeteria orders. Patterns: Hot meals top overall but Drinks top at the
    Main Cafeteria; March is the busiest month."""
    cats = ["Hot meals", "Sandwiches", "Drinks", "Snacks", "Desserts"]
    months = [8, 10, 15, 10, 8, 5, 4, 6, 9, 10, 9, 7]
    base_price = {"Hot meals": 7.5, "Sandwiches": 5.0, "Drinks": 2.5, "Snacks": 2.0, "Desserts": 3.5}
    rows = []
    for _ in range(800):
        caf = g.pick(["Main Cafeteria", "North Hall", "Library Café"], [45, 30, 25])
        cw = [22, 16, 34, 15, 13] if caf == "Main Cafeteria" else [38, 22, 12, 16, 12]
        cat = g.pick(cats, cw)
        rows.append({
            "ordered_at": g.date_in_year(months),
            "cafeteria": caf,
            "item_category": cat,
            "payment_method": g.pick(["Card", "Student ID", "Cash"], [50, 35, 15]),
            "price": round(base_price[cat] + float(g.rng.uniform(-1, 1)), 2),
        })
    return finish(rows, "ordered_at", "order_id", "ORD")


def med_a(g: Gen) -> list[dict]:
    """Event registrations. Patterns: Website is the top channel overall but
    Mobile app is top for Workshops; Conferences have the highest average price."""
    types = ["Workshop", "Lecture", "Conference", "Social", "Career fair"]
    names = {
        "Workshop": ["Python Basics", "Academic Writing", "3D Printing Intro"],
        "Lecture": ["Climate Futures", "History of Maps", "Ethics in AI"],
        "Conference": ["Research Week", "Health Sciences Summit", "Design Forum"],
        "Social": ["Welcome Picnic", "Quiz Night", "Winter Social"],
        "Career fair": ["Tech Careers Day", "Graduate Jobs Fair", "Startup Meetup"],
    }
    price = {"Workshop": 22, "Lecture": 8, "Conference": 48, "Social": 12, "Career fair": 5}
    channels = ["Website", "Mobile app", "Front desk"]
    months = [6, 9, 11, 10, 8, 5, 3, 5, 11, 12, 11, 9]
    rows = []
    for _ in range(1200):
        et = g.pick(types, [30, 25, 15, 18, 12])
        chw = [30, 52, 18] if et == "Workshop" else [56, 29, 15]
        rows.append({
            "registered_at": g.date_in_year(months),
            "faculty": g.pick(["Science", "Arts", "Engineering", "Business", "Medicine"], [25, 20, 22, 18, 15]),
            "attendee_type": g.pick(["Student", "Staff", "External"], [60, 25, 15]),
            "event_type": et,
            "event_name": g.pick(names[et], [1, 1, 1]),
            "channel": g.pick(channels, chw),
            "ticket_price": g.money(price[et], price[et] * 0.15),
        })
    return finish(rows, "registered_at", "registration_id", "REG")


def med_b(g: Gen) -> list[dict]:
    """Room bookings. Patterns: Study group is the top purpose overall but
    Teaching is top for Seminar rooms; Lecture halls have the longest bookings."""
    rooms = {
        "Seminar room": ["S1.04", "S2.11", "S3.02"],
        "Study room": ["R0.12", "R0.14", "R1.03"],
        "Lecture hall": ["Hall A", "Hall B", "Hall C"],
        "Lab": ["Lab 1", "Lab 2", "Lab 3"],
        "Meeting room": ["M1.01", "M2.05", "M3.08"],
    }
    hours = {"Seminar room": 2.0, "Study room": 1.5, "Lecture hall": 3.5, "Lab": 2.5, "Meeting room": 1.0}
    purposes = ["Teaching", "Study group", "Meeting", "Event"]
    months = [6, 9, 11, 10, 8, 5, 3, 5, 11, 12, 11, 9]
    rows = []
    for _ in range(1200):
        rt = g.pick(list(rooms), [30, 25, 15, 18, 12])
        pw = [52, 22, 18, 8] if rt == "Seminar room" else [20, 45, 25, 10]
        dur = max(0.5, round(float(g.rng.normal(hours[rt], 0.5)) * 2) / 2)
        rows.append({
            "booked_for": g.date_in_year(months),
            "building": g.pick(["Library", "Engineering", "Science", "Arts", "Business"], [25, 22, 20, 18, 15]),
            "booker_type": g.pick(["Student", "Staff", "External"], [60, 30, 10]),
            "room_type": rt,
            "room": g.pick(rooms[rt], [1, 1, 1]),
            "purpose": g.pick(purposes, pw),
            "duration_hours": dur,
        })
    return finish(rows, "booked_for", "booking_id", "BKG")


def high_a(g: Gen) -> list[dict]:
    """Equipment requests. Pattern: Business has by far the most rejections."""
    depts = ["Engineering", "Science", "Arts", "Business", "Medicine", "Library"]
    dept_w = [22, 20, 15, 18, 13, 12]
    reject_p = {"Engineering": 0.15, "Science": 0.14, "Arts": 0.18, "Business": 0.36, "Medicine": 0.15, "Library": 0.18}
    items = {
        "Laptop": {"ProBook 14": 1100, "AirLite 13": 1300, "WorkStation 16": 2100},
        "Monitor": {"24-inch monitor": 220, "27-inch monitor": 340, "Ultrawide 34": 620},
        "Projector": {"Classroom projector": 750, "Portable projector": 420, "Laser projector": 1600},
        "Lab equipment": {"Microscope": 1800, "Centrifuge": 2600, "Oscilloscope": 1400},
        "Furniture": {"Standing desk": 480, "Office chair": 260, "Bookshelf": 150},
    }
    months = [9, 8, 9, 7, 6, 6, 5, 10, 12, 10, 8, 10]
    rows = []
    for _ in range(1500):
        dept = g.pick(depts, dept_w)
        cat = g.pick(list(items), [30, 22, 12, 18, 18])
        item = g.pick(list(items[cat]), [40, 35, 25])
        r = float(g.rng.random())
        status = "Rejected" if r < reject_p[dept] else ("Pending" if r < reject_p[dept] + 0.25 else "Approved")
        base = items[cat][item]
        rows.append({
            "requested_at": g.date_in_year(months),
            "department": dept,
            "requester_role": g.pick(["Faculty", "Staff", "Student"], [45, 35, 20]),
            "funding_source": g.pick(["Department budget", "Research grant", "Central IT"], [50, 30, 20]),
            "category": cat,
            "item": item,
            "status": status,
            "priority": g.pick(["Low", "Medium", "High"], [35, 45, 20]),
            "cost": g.money(base, base * 0.12),
            "requester": g.name(),
        })
    return finish(rows, "requested_at", "request_id", "REQ")


def high_b(g: Gen) -> list[dict]:
    """IT helpdesk tickets. Pattern: HR has by far the most open tickets."""
    depts = ["Finance", "HR", "Engineering", "Science", "Arts", "Library"]
    dept_w = [18, 15, 22, 20, 13, 12]
    open_p = {"Finance": 0.14, "HR": 0.38, "Engineering": 0.15, "Science": 0.14, "Arts": 0.17, "Library": 0.16}
    issues = {
        "Hardware": {"Laptop won't start": 9, "Broken screen": 14, "Keyboard fault": 5},
        "Software": {"Install request": 3, "App crash": 6, "Licence expired": 4},
        "Network": {"VPN connection": 7, "Wi-Fi drop-outs": 10, "Slow network": 12},
        "Accounts": {"Password reset": 1, "Locked account": 2, "Access request": 8},
        "Printing": {"Paper jam": 1.5, "Printer offline": 4, "Toner empty": 2},
    }
    technicians = ["Alex Romero", "Bea Lindgren", "Chidi Obi", "Dana Kraus",
                   "Eitan Levi", "Fatima Noor", "Gus Hartley", "Hana Sato"]
    months = [9, 8, 9, 7, 6, 6, 5, 10, 12, 10, 8, 10]
    rows = []
    for _ in range(1500):
        dept = g.pick(depts, dept_w)
        cat = g.pick(list(issues), [22, 25, 18, 20, 15])
        issue = g.pick(list(issues[cat]), [40, 35, 25])
        r = float(g.rng.random())
        status = "Open" if r < open_p[dept] else ("In progress" if r < open_p[dept] + 0.2 else "Resolved")
        base = issues[cat][issue]
        rows.append({
            "opened_at": g.date_in_year(months),
            "department": dept,
            "requester_role": g.pick(["Faculty", "Staff", "Student"], [40, 40, 20]),
            "channel": g.pick(["Email", "Phone", "Portal"], [35, 25, 40]),
            "category": cat,
            "issue": issue,
            "status": status,
            "priority": g.pick(["Low", "Medium", "High"], [35, 45, 20]),
            "time_spent_hours": round(max(0.2, float(g.rng.gamma(2.0, base / 2.0))), 1),
            "technician": g.pick(technicians, [1] * len(technicians)),
        })
    return finish(rows, "opened_at", "ticket_id", "TCK")


GENERATORS = {
    "practice": practice, "low_a": low_a, "low_b": low_b,
    "med_a": med_a, "med_b": med_b, "high_a": high_a, "high_b": high_b,
}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for dashboard_id, fn in GENERATORS.items():
        rows = fn(Gen(args.seed, dashboard_id))
        payload = {"dashboardId": dashboard_id, "seed": args.seed, "rowCount": len(rows), "rows": rows}
        path = OUT_DIR / f"{dashboard_id}.json"
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
            f.write("\n")
        print(f"{dashboard_id:9s} {len(rows):5d} rows -> {path.relative_to(REPO)}")


if __name__ == "__main__":
    main()
