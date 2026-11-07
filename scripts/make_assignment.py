"""Create the participant assignment table.

Usage (from the repo root):
    python scripts/make_assignment.py            # 48 participants
    python scripts/make_assignment.py --n 60

Writes study/assignment/assignment.csv with columns
participantCode, condition, lowVersion, medVersion, highVersion, order

Balancing:
- Conditions alternate (P01 assistant, P02 guide, ...), so they stay 50/50
  even if recruitment stops early.
- Within each condition, the k-th participant gets level order k % 6 (all six
  permutations) and version set (k + k // 6) % 4. The four version sets give
  every level 'a' and 'b' equally often, and every order meets every version
  set once per 24 participants.
- The practice dashboard always comes first and is not listed here.
"""
from __future__ import annotations

import argparse
import csv
from itertools import permutations
from pathlib import Path

import pandas as pd

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "study" / "assignment" / "assignment.csv"

CONDITIONS = ["assistant", "guide"]
ORDERS = ["-".join(p) for p in permutations(["low", "med", "high"])]
# (low, med, high) versions; each level is 'a' in exactly two of the four sets.
VERSION_SETS = [("a", "a", "a"), ("a", "b", "b"), ("b", "a", "b"), ("b", "b", "a")]


def build(n: int) -> list[dict]:
    rows = []
    for i in range(n):
        condition = CONDITIONS[i % 2]
        k = i // 2  # position within this condition
        low, med, high = VERSION_SETS[(k + k // 6) % 4]
        rows.append({
            "participantCode": f"P{i + 1:02d}",
            "condition": condition,
            "lowVersion": f"low_{low}",
            "medVersion": f"med_{med}",
            "highVersion": f"high_{high}",
            "order": ORDERS[k % 6],
        })
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--n", type=int, default=48, help="number of participants (default 48)")
    args = parser.parse_args()

    rows = build(args.n)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)

    df = pd.DataFrame(rows)
    print(f"Wrote {len(df)} participants -> {OUT.relative_to(REPO)}\n")
    print("Participants per condition:")
    print(df["condition"].value_counts().sort_index().to_string(), "\n")
    for level in ["lowVersion", "medVersion", "highVersion"]:
        print(f"{level} by condition:")
        print(pd.crosstab(df[level], df["condition"]).to_string(), "\n")
    print("Level order by condition:")
    print(pd.crosstab(df["order"], df["condition"]).to_string())


if __name__ == "__main__":
    main()
