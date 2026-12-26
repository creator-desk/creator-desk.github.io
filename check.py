"""Check that every registered address has its page, and that each page keeps its rules.

    python3 check.py                                   the files here
    python3 check.py https://creator-desk.github.io    the live site, byte for byte
"""
import base64
import hashlib
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
# Address on the site: the file that answers there.
ADDRESSES = {
    "tiktok-cli/": "tiktok-cli/index.html",
    "tiktok-cli/privacy.html": "tiktok-cli/privacy.html",
    "tiktok-cli/terms.html": "tiktok-cli/terms.html",
    "youtube-cli/": "youtube-cli/index.html",
    "youtube-cli/privacy.html": "youtube-cli/privacy.html",
    "youtube-cli/terms.html": "youtube-cli/terms.html",
    "meta-cli/": "meta-cli/index.html",
    "meta-cli/callback": "meta-cli/callback.html",
    "creator-portal/": "creator-portal/index.html",
    "creator-portal/privacy.html": "creator-portal/privacy.html",
}
FOLDERS = sorted({a.split("/")[0] for a in ADDRESSES})


def served():
    """Every served file by address, with the short addresses above."""
    files = {str(f.relative_to(ROOT)): f for d in FOLDERS for f in (ROOT / d).rglob("*") if f.is_file()}
    return files | {address: ROOT / name for address, name in ADDRESSES.items()}


def problems():
    if not (ROOT / ".nojekyll").exists():
        yield ".nojekyll is missing"
    for address, name in ADDRESSES.items():
        if not (ROOT / name).is_file():
            yield f"{address}: {name} is missing"
    for d in FOLDERS:
        for page in (ROOT / d).rglob("*.html"):
            text, name = page.read_text(), page.relative_to(ROOT)
            if not re.search(r'<meta name="robots" content="noindex">', text):
                yield f"{name}: no noindex"
            # A page's own policy must allow its inline script and style, or the browser drops them.
            if "Content-Security-Policy" in text:
                for tag, inline in re.findall(r"<(script|style)>(.*?)</\1>", text, re.S):
                    digest = base64.b64encode(hashlib.sha256(inline.encode()).digest()).decode()
                    if f"'sha256-{digest}'" not in text:
                        yield f"{name}: its policy blocks its own {tag}"
            for link in re.findall(r'(?:href|src)="([^"#?]+)', text):
                if re.match(r"[a-z]+:", link):
                    continue
                target = page.parent / link
                if not (target / "index.html" if target.is_dir() else target).is_file():
                    yield f"{name}: {link} leads nowhere"


def live(base):
    for address, file in sorted(served().items()):
        request = urllib.request.Request(f"{base.rstrip('/')}/{address}", headers={"Cache-Control": "no-cache"})
        try:
            with urllib.request.urlopen(request, timeout=30) as answer:
                if answer.read() != file.read_bytes():
                    yield f"{address}: not the file here"
        except OSError as e:
            yield f"{address}: {e}"


if __name__ == "__main__":
    found = list(problems()) + (list(live(sys.argv[1])) if len(sys.argv) > 1 else [])
    print("\n".join(found) or f"{len(served())} addresses pass")
    sys.exit(bool(found))
