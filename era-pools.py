#!/usr/bin/env python3
"""List the words that Wikipedia uses about an era, sorted into kinds, to choose from when writing its word pools.

  ./era-pools.py rome                 candidates for one era
  ./era-pools.py --all                every era below
  ./era-pools.py --check              which words in site/pools/<era>-*.txt the articles don't mention

The articles come from the offline Wikipedia on wikipi, through wordtools. WordNet says which words are foods, workers,
things, places or events. It can't tell which ones suit a story ("bank" the building, or the river's), so nothing
is written to site/pools: choose from the lists, and put your choices there by hand. Only single words are taken,
never sentences.
"""
import argparse
import json
import re
import sys
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

API = "http://wikipi.local/words/api/"
ERAS = {
    "bronzeage": ["Bronze Age", "Minoan civilization", "Mycenaean Greece", "Uluburun shipwreck", "Minoan palaces", "Late Bronze Age collapse", "Babylon"],
    "rome": ["Culture of ancient Rome", "Ancient Roman cuisine", "Food and dining in the Roman Empire", "Roman festivals", "Ancient Roman architecture", "Roman commerce", "Pompeii", "Subura"],
    "tang": ["Tang dynasty", "Chang'an", "Chinese tea culture", "An Lushan rebellion", "Silk Road", "Lantern Festival"],
    "viking": ["Viking Age", "Vikings", "Hedeby", "Birka", "Norse mythology", "Longhouse", "Thing (assembly)", "Viking ships"],
    "renaissance": ["Italian Renaissance", "Florence", "Republic of Florence", "Arte della Lana", "Venetian Arsenal", "Carnival of Venice", "Italian cuisine", "Guilds of Florence"],
    "edo": ["Edo period", "Edo", "Edo society", "Fires in Edo", "Yoshiwara", "Japanese cuisine", "Kabuki", "Tōkaidō (road)"],
    "victorian": ["Victorian era", "Victorian London", "Costermonger", "Great Stink", "The Great Exhibition", "Street food", "Workhouse", "Victorian cuisine"],
    "twenties": ["Roaring Twenties", "Prohibition in the United States", "Speakeasy", "Harlem Renaissance", "Jazz Age", "Flapper", "Cuisine of New York City", "Dance marathon"],
    "homefront": ["British home front during World War II", "Rationing in the United Kingdom", "The Blitz", "Women's Land Army", "Dig for Victory", "Evacuations of civilians in Britain during World War II", "Air Raid Precautions", "Woolton pie"],
}
ROOTS = {
    "foods": ["food.n.01", "food.n.02", "beverage.n.01"],
    "people": ["worker.n.01", "merchant.n.01", "leader.n.01", "clergyman.n.01", "entertainer.n.01", "traveler.n.01"],
    "things": ["instrumentality.n.03", "clothing.n.01", "decoration.n.01"],
    "places": ["structure.n.01", "tract.n.01", "way.n.06"],
    "events": ["celebration.n.01", "festival.n.02", "gathering.n.01", "misfortune.n.01", "ceremony.n.01", "conflict.n.01", "crime.n.01"],
}


def get(path, **params):
    with urllib.request.urlopen(f"{API}{path}?{urllib.parse.urlencode(params)}", timeout=90) as r:
        return json.load(r)


def article(title):
    try:
        d = get("corpus/wiki", title=title)
        return d.get("text", "") if d.get("found", True) else ""
    except OSError as e:
        print(f"  (no article “{title}”: {e})", file=sys.stderr)
        return ""


def kinds():
    out = {}
    for kind, roots in ROOTS.items():
        for root in roots:
            try:
                words = get("branch", root=root, depth=12)["words"]
            except OSError:
                sys.exit(f"wordtools has no WordNet sense called {root}, or can’t be reached")
            for w in words:
                if w["main"] and len(w["word"]) > 2:
                    out.setdefault(w["word"].lower(), kind)
    return out


def singular(w):
    for end, new in (("ies", "y"), ("ches", "ch"), ("shes", "sh"), ("sses", "ss"), ("xes", "x"), ("men", "man"), ("s", "")):
        if w.endswith(end) and not w.endswith("ss"):
            return w[: -len(end)] + new
    return w


def count(text):
    words = re.findall(r"[^\W\d_]+(?:['’-][^\W\d_]+)*", text.lower())
    c = Counter()
    for i, w in enumerate(words):
        c[singular(w)] += 1
        if i:
            c[f"{words[i - 1]} {singular(w)}"] += 1
    return c


def known(entry, found):
    """Is this phrase, or every word of it that matters, in the articles?"""
    words = [singular(w) for w in re.findall(r"[^\W\d_]+(?:['’-][^\W\d_]+)*", entry.lower()) if w not in ("a", "an", "the", "of", "by", "for", "and")]
    return bool(found[entry.lower()]) or all(found[w] or found[w.replace("’", "'")] for w in words)


def read(era, pool):
    texts = list(pool.map(article, ERAS[era]))
    missing = [t for t, x in zip(ERAS[era], texts) if not x]
    return count("\n".join(texts)), missing


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("era", nargs="*", help="one or more eras")
    p.add_argument("--all", action="store_true")
    p.add_argument("--check", action="store_true")
    a = p.parse_args()
    eras = list(ERAS) if a.all or a.check else a.era
    if not eras:
        p.error("name an era, or use --all")
    with ThreadPoolExecutor(3) as pool:  # wikipi has other work to do
        if a.check:
            from pathlib import Path
            for era in eras:
                found, _ = read(era, pool)
                for f in sorted((Path(__file__).resolve().parent / "site" / "pools").glob(f"{era}-*.txt")):
                    words = [w for w in f.read_text().split("\n") if w and not w.startswith("#")]
                    absent = [w for w in words if not known(w, found)]
                    print(f"{f.stem}: {len(words) - len(absent)} of {len(words)} in the articles. Not there: {', '.join(absent) or 'none'}")
            return
        kind = kinds()
        for era in eras:
            found, missing = read(era, pool)
            print(f"\n## {era}" + (f"  (no article: {', '.join(missing)})" if missing else ""))
            for k in ROOTS:
                top = [w for w, n in found.most_common() if kind.get(w) == k][:90]
                print(f"{k}: {', '.join(top)}")


if __name__ == "__main__":
    main()
