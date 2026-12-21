"""Read simulated pairs into an in-memory SQLite database. No installation or server."""
from pathlib import Path
import csv
import gzip
import sqlite3

HERE = Path(__file__).resolve().parent


def require(value, message):
    if not value:
        raise ValueError(message)


def run():
    db = sqlite3.connect(":memory:")
    db.execute("""
        CREATE TABLE pairs (
            seed_a INTEGER, seed_b INTEGER, profile TEXT, choice_a INTEGER, choice_b INTEGER,
            swapped_a INTEGER, swapped_b INTEGER, aligned_wins INTEGER, exchanged_wins INTEGER,
            per_condition INTEGER, d INTEGER,
            CHECK(seed_a BETWEEN 910001 AND 946000 AND seed_b BETWEEN 910001 AND 946000),
            CHECK(choice_a IN (1,3,4,6) AND choice_b IN (1,3,4,6)),
            CHECK(swapped_a = choice_b AND swapped_b = choice_a),
            CHECK(per_condition = 48 AND d = aligned_wins - exchanged_wins),
            CHECK(aligned_wins BETWEEN 0 AND 48 AND exchanged_wins BETWEEN 0 AND 48),
            CHECK(choice_a <> choice_b OR d = 0)
        )
    """)
    with gzip.open(HERE / "pairs.csv.gz", "rt", encoding="utf-8", newline="") as source:
        reader = csv.reader(source)
        fields = [row[1] for row in db.execute("PRAGMA table_info(pairs)")]
        require(next(reader) == fields, "Unexpected CSV header")
        db.executemany("INSERT INTO pairs VALUES (?,?,?,?,?,?,?,?,?,?,?)", reader)
    seeds = db.execute("""
        SELECT COUNT(*) FROM (SELECT seed_a FROM pairs UNION SELECT seed_b FROM pairs)
    """).fetchone()[0]
    require(seeds == 35932, "Duplicate or missing decisions")
    counts = {}
    for x, y in (("choice_a", "choice_b"), ("swapped_a", "swapped_b")):
        # Both field names above are constants.
        counts[x] = dict(db.execute(f"""
            SELECT target, COUNT(*) FROM (
                SELECT {x} AS target FROM pairs UNION ALL SELECT {y} FROM pairs
            ) GROUP BY target ORDER BY target
        """))
    require(counts["choice_a"] == counts["swapped_a"] == {1: 1699, 3: 5186, 4: 6648, 6: 22399},
            "Unexpected distribution")
    result = db.execute((HERE / "compare.sql").read_text(encoding="utf-8"))
    values = result.fetchone()
    print("Matched target counts per group:", counts["choice_a"])
    for column, value in zip(result.description, values):
        print(f"{column[0]} = {value}")
    require(values == (17966, 8863, 862368, 506047, 484424, 58.6811, 56.1737, 2.5074),
            "Results differ from the published baseline")
    db.close()


if __name__ == "__main__":
    run()
