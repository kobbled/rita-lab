#!/usr/bin/env python3
"""Turn your own vault writing into texts for RiTa Lab's Corpora pages.

  ./own-corpora.py            make site/corpora/own/ on this computer (git-ignored) and list what went in
  ./own-corpora.py --list     only list what would go in and what's left out, and why
  ./own-corpora.py --push     also copy it to wikipi

The files are never committed: this repo is public. On wikipi they sit in the same git-ignored folder, so anyone
on the home network can read them, like the rest of the site.

Left out: anything under a Covers folder, notes whose `author:` isn't you, and notes with `corpus: false`.
Song notes use only what's under a "lyrics" heading, if they have one. Chord lines, embeds and code are dropped.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

VAULT = Path(os.environ.get("VAULT", "~/Documents/personal_vault")).expanduser()
OUT = Path(__file__).resolve().parent / "site" / "corpora" / "own"
HOST = os.environ.get("RITA_HOST", "wikipi@wikipi.local")
DEST = os.environ.get("RITA_DEST", "/srv/sites/rita-lab")
ME = {a.strip().lower() for a in os.environ.get("RITA_ME", "me,kobbled").split(",")}

# id, name, folder in the vault, how to read it
SOURCES = [
    ("lyrics", "My lyrics", "Spaces/kobbled/music/Song Ideas", "lines"),
    ("poems", "My poems", "Topics/Poetry", "lines"),
    ("writing", "My writing", "Spaces/kobbled/writing", "sentences"),
]
MIN_WORDS = 4

CHORD = re.compile(r"[A-G](?:#|b)?(?:maj|min|m|M|dim|aug|Aug|sus|Sus|add|Add)*\d*(?:(?:sus|add|b|#)\d*)*(?:/[A-G](?:#|b)?)?\.?")
FRONT = re.compile(r"\A---\n(.*?)\n---\s*(?:\n|\Z)", re.S)


def properties(text: str) -> tuple[dict, str]:
    """Just enough YAML: `key: value` and `key:` followed by `  - item` lines."""
    m = FRONT.match(text)
    if not m:
        return {}, text
    props, key = {}, None
    for line in m.group(1).split("\n"):
        if item := re.match(r"\s*-\s+(.*)", line):
            if key:
                props[key].append(item.group(1).strip().strip("\"'"))
        elif pair := re.match(r"([\w -]+):\s*(.*)", line):
            key = pair.group(1).strip().lower()
            props[key] = [pair.group(2).strip().strip("\"'")] if pair.group(2).strip() else []
    return props, text[m.end():]


def is_chords(line: str) -> bool:
    """A line of nothing but chord names: "Am.   G.   F Aug.", "C (B note) Fmaj7 (high E)"."""
    words = [w for w in re.split(r"[\s\-–|,>]+", re.sub(r"\([^)]*\)", " ", line)) if w]
    chords = [w for w in words if CHORD.fullmatch(w)]
    return bool(chords) and all(w in chords or re.fullmatch(r"(?i)aug\.?|dim\.?|note|x\d+", w) for w in words)


def body(text: str, songs: bool) -> str:
    text = re.sub(r"^(`{3,}|~{3,}).*?^\1\s*$", "", text, flags=re.S | re.M)       # code, dataview, media blocks
    text = re.sub(r"%%.*?%%|<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)", "", text)               # embeds
    sections = [("", [])]
    for line in text.split("\n"):
        if h := re.match(r"(#{1,6})\s+(.*)", line):
            sections.append((h.group(2).strip().lower(), []))
        else:
            sections[-1][1].append(line)
    if songs and any("lyric" in name for name, _ in sections):
        sections = [s for s in sections if "lyric" in s[0]]
    elif songs:                                                                      # no lyrics heading: skip the technical ones
        sections = [s for s in sections if not s[0]]
    out = []
    for _, lines in sections:
        for line in lines:
            line = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", line)
            line = re.sub(r"\[([^\]]*)\]\([^)]*\)|https?://\S+", r"\1", line)
            line = re.sub(r"^\s*(?:[-*+]|\d+\.|>)\s+(?:\[.\]\s+)?", "", line)
            line = re.sub(r"[*_`=~]{1,3}|<[^>]+>|\s#[\w/-]+|_{2,}|\s-x\d*$", "", line).strip().lstrip(",;").strip()
            if songs and (is_chords(line) or re.match(r"(?i)(tuning|capo|key|bpm|tempo|scale)\b", line)):
                continue
            out.append("" if not re.search(r"\w", line) else line)
        out.append("")
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip()


def collect():
    """[(source, [(name, text)], [(name, reason)])]"""
    result = []
    for source in SOURCES:
        folder, kept, left = VAULT / source[2], [], []
        for p in sorted(folder.rglob("*.md")) if folder.is_dir() else []:
            name = str(p.relative_to(folder))
            if any(part.lower() == "covers" for part in p.parts):
                left.append((name, "a cover"))
                continue
            props, text = properties(p.read_text("utf-8", errors="replace").replace("\r\n", "\n"))
            author = [a for a in props.get("author", []) if a]
            if [v.lower() for v in props.get("corpus", [])] == ["false"]:
                left.append((name, "corpus: false"))
            elif author and not all(a.strip("[]").lower() in ME for a in author):
                left.append((name, f"by {', '.join(author)}"))
            else:
                text = body(text, songs=source[0] == "lyrics")
                if len(text.split()) < MIN_WORDS:
                    left.append((name, "no text of its own"))
                else:
                    kept.append((name, text))
        result.append((source, kept, left))
    return result


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list", action="store_true", help="only show what would go in")
    ap.add_argument("--push", action="store_true", help="copy to wikipi after building")
    args = ap.parse_args()
    if not VAULT.is_dir():
        sys.exit(f"No vault at {VAULT}. Set VAULT=/path/to/vault.")

    found = collect()
    for (_, name, folder, _), kept, left in found:
        print(f"\n{name} ({folder}): {sum(len(t.split()) for _, t in kept)} words from {len(kept)} notes")
        for n, t in kept:
            print(f"  + {n} ({len(t.split())} words)")
        for n, why in left:
            print(f"  - {n}: {why}")
    if args.list:
        return

    # refuse to write where git would pick the files up
    if subprocess.run(["git", "check-ignore", "-q", str(OUT / "index.json")], cwd=OUT.parent.parent.parent).returncode != 0:
        sys.exit(f"\n{OUT} isn't git-ignored, so your writing could end up in a public repo. Nothing written.")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="own-corpora-"))
    index = []
    for (cid, name, _, unit), kept, _ in found:
        if kept:
            (tmp / f"{cid}.txt").write_text("\n\n".join(t for _, t in kept) + "\n", "utf-8")
            index.append({"id": cid, "name": name, "file": f"{cid}.txt", "unit": unit, "note": f"From {len(kept)} of your notes."})
    if not index:
        shutil.rmtree(tmp)
        sys.exit("\nNothing to write.")
    (tmp / "index.json").write_text(json.dumps(index, indent=1, ensure_ascii=False), "utf-8")
    OUT.mkdir(exist_ok=True)
    for old in OUT.iterdir():
        if old.suffix in (".txt", ".json") and not (tmp / old.name).exists():
            old.unlink()
    for f in tmp.iterdir():
        shutil.copyfile(f, OUT / f.name)
    shutil.rmtree(tmp)
    print(f"\nWrote {len(index)} text{'s' if len(index) != 1 else ''} to {OUT}")

    if args.push:
        ssh = "ssh -o HostKeyAlias=192.168.1.65"
        check = subprocess.run([*ssh.split(), HOST, f"cd {DEST} && git check-ignore -q site/corpora/own/index.json"])
        if check.returncode != 0:
            sys.exit("The Pi's copy of the site doesn't ignore corpora/own yet. Run ./deploy.sh first, then --push again.")
        subprocess.run(["rsync", "-rt", "--delete", "-e", ssh, f"{OUT}/", f"{HOST}:{DEST}/site/corpora/own/"], check=True)
        print(f"Copied to {HOST}:{DEST}/site/corpora/own/")


if __name__ == "__main__":
    main()
