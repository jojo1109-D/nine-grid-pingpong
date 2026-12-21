"""Build four standalone pages and a player ZIP. Python 3.10+, standard library only."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import argparse
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
DEST = ROOT / "docs"
VERSION = "v003"
ARCHIVE = f"nine-grid-{VERSION}.zip"
ENGINE = ("players", "spin", "exchange", "playbook", "opponent", "game", "paired")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(p):
    return p.read_text(encoding="utf-8-sig")


def js(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).replace("</", "<\\/")


def inline_app(folder):
    # Keep the two original distributions' script boundaries and line endings.
    practice = folder == "practice"
    base = SRC / folder
    html = read(base / "index.html")
    if not practice:
        html = html.replace('name="game-release" content="dev"', f'name="game-release" content="{VERSION}"')
        html = html.replace('id="release-version">开发版', f'id="release-version">{VERSION}')
    require(f'name="game-release" content="{VERSION}"' in html, f"Review {folder} version")
    scripts = []

    def style(m):
        css = read(base / m.group(1))
        require("</style" not in css.lower(), "Unexpected style tag")
        return "<style>\n" + css + "\n</style>"

    def script(m):
        file = m.group(1)
        source = read(base / file)
        require("</script" not in source.lower(), f"Unexpected script tag in {file}")
        scripts.append("// " + file + "\n" + source if practice else "<script>\n" + source + "\n</script>")
        return ""

    html = re.sub(r'<link rel="stylesheet" href="([\w-]+\.css)">', style, html)
    pattern = r'<script defer src="([\w.-]+\.js)"></script>'
    html = re.sub(pattern if practice else r"^\s*" + pattern, script, html, flags=re.M)
    require(len(scripts) == (13 if practice else 10), f"Unexpected script list for {folder}")
    bundle = "<script>\n" + "\n;\n".join(scripts) + "\n</script>" if practice else "\n".join(scripts)
    return html.replace("</body>", bundle + "\n</body>")


def lab_tables():
    directory = SRC / "lab"
    table = json.loads(read(directory / "all.json"))
    confirms = json.loads(read(directory / "confirm.json"))["rows"]
    options = [r for r in json.loads(read(directory / "proposal.json"))["a"] if r["target"] in (3, 5)]
    require(len(table) == 12 and len(confirms) == len(options) == 6, "Check lab data")
    require(all(x["newRule"]["count"] == 16384 for x in confirms), "Check holdout sizes")
    return table, confirms, options


def lab():
    base = SRC / "lab"
    table, confirms, options = lab_tables()
    engine = [f"// {n}.js\n" + read(SRC / "practice" / (n + ".js")) for n in ENGINE]
    # Match the original pair of line breaks between the two archived lab modules.
    engine.extend(read(base / n).rstrip("\n") + "\n\n" for n in ("engine.js", "proposal.js"))
    grid = [{k: row[k] for k in ("mode", "tempo", "hist", "left", "right")} for row in table]
    checks = [{k: v for k, v in row.items() if k in ("target", "position", "newRule")} for row in confirms]
    return (read(base / "desk.html").replace("__CSS__", read(base / "desk.css"))
            .replace("__CORE__", "\n;\n".join(engine)).replace("__DESK__", read(base / "desk.js"))
            .replace("__CHECKS__", json.dumps(checks)).replace("__GRID__", js(grid))
            .replace("__PLAN_GRID__", js(options)))


def home(offline=False):
    base = SRC / "home"
    # One fixed example from the lab, with two histories and six settings.
    table, _, _ = lab_tables()
    cases = {}
    for row in table:
        sample = next(x for x in row["cases"] if x["seed"] == 7 and x["zone"] == 3)
        key = "-".join(row[k] for k in ("mode", "tempo", "hist"))
        cases[key] = [round((row["x0"] - 0.5) * 100), sample["action"], round(sample["press"], 3)]
    require(len(cases) == 12, "Missing seventh-serve examples")
    page = (read(base / "index.html").replace("__STYLE__", read(base / "style.css"))
            .replace("__COURT__", read(base / "court.svg")).replace("__SCRIPT__", read(base / "opening.js"))
            .replace("__CASES__", js(cases)).replace("__VERSION__", VERSION))
    payload = js(inline_app("match")).replace("<", "\\u003c") if offline else "null"
    return (page.replace("__DOWNLOAD__", "play.html" if offline else ARCHIVE)
            .replace("__FILE__", "nine-grid-" + VERSION + ".html" if offline else ARCHIVE)
            .replace("__LINK__", "另存正式版" if offline else "下载离线包")
            .replace("__DESC__", "当前是离线包，四个网页请放在一起。" if offline else "解压后打开 index.html，断网也能玩。")
            .replace("__SINGLE__", payload))


def package(contents):
    out = BytesIO()
    with ZipFile(out, "w") as archive:
        for name, data in contents.items():
            require("/" not in name and "\\" not in name and name.endswith(".html"), "Bad ZIP entry")
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    return out.getvalue()


def verify_html(text, name):
    require(not re.search(r"__(?:CSS|CHECKS|CORE|DESK|GRID|PLAN_GRID|SCRIPT|STYLE|COURT|CASES|VERSION|DOWNLOAD|LINK|FILE|DESC|SINGLE)__", text),
            f"Unexpanded template in {name}")
    require(not re.search(r"<script[^>]*\bsrc=|<link[^>]+stylesheet|\bfetch\(|XMLHttpRequest|sendBeacon\(", text, re.I),
            f"Unexpected external dependency in {name}")
    require(text.count("<script>") == text.count("</script>") > 0, f"Script boundaries in {name}")


def artifacts():
    pages = {"index.html": home(), "play.html": inline_app("match"),
             "practice.html": inline_app("practice"), "lab.html": lab()}
    for name, source in pages.items():
        verify_html(source, name)
    result = {k: v.encode("utf-8") for k, v in pages.items()}
    local_index = home(offline=True)
    verify_html(local_index, "offline index")
    offline = {**result, "index.html": local_index.encode("utf-8")}
    require(ARCHIVE.encode() not in offline["index.html"], "Offline ZIP must not link to itself")
    result[ARCHIVE] = package(offline)
    return result


def equivalent(name, given, built):
    # zlib encoders on different platforms may produce different compressed bytes.
    if name != ARCHIVE:
        return given == built
    with ZipFile(BytesIO(given)) as a, ZipFile(BytesIO(built)) as b:
        return (not a.comment and a.namelist() == b.namelist()
                and all(a.read(f) == b.read(f) for f in b.namelist()))


def main():
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("--check", action="store_true", help="verify published files without writing")
    args = cmd.parse_args()
    data = artifacts()
    if not args.check:
        DEST.mkdir(exist_ok=True)
        if not (DEST / ".nojekyll").exists():
            (DEST / ".nojekyll").touch()
    require((DEST / ".nojekyll").is_file(), "Missing .nojekyll")
    for name, body in data.items():
        path = DEST / name
        if args.check:
            require(path.is_file() and equivalent(name, path.read_bytes(), body), f"Rebuild {name}")
        else:
            path.write_bytes(body)
        published = path.read_bytes()
        print(hashlib.sha256(published).hexdigest()[:12], len(published), name)
    other = set(f.name for f in DEST.iterdir()) - set(data) - {".nojekyll"}
    require(not other, f"Unexpected files in docs: {other}")
    print("Verified." if args.check else "Built. No upload performed.")


if __name__ == "__main__":
    main()
