"""
Keeps scripted visits out of GA4 and AdSense.

In December 2026 about 60% of GA4 page views were "Direct" visits from
Singapore and China data centres: 0-1% engagement, 0-4 s sessions, no
scroll or tap. AdSense filled 2% of their ad requests. They inflate GA4 and
count against the AdSense account's traffic quality. The Teachings.ai guard
(navigator.webdriver only, 2026-12-28) did not stop them, so this guard also
waits for a real interaction.

Each page's static loaders

    <script async src=".../gtag/js?id=G-51XLJE4TVH"></script>
    <script> dataLayer ... gtag('js') ... gtag('config', ...) </script>
    <script>/* AdSense only on the production host ... */ ... </script>

become one inline block (GUARD below) that always defines dataLayer and
gtag(), and loads gtag.js, then adsbygoogle.js and /ads.js on the production
host only, on the visitor's first scroll, wheel, key press, tap or pointer
move. Browsers that set navigator.webdriver never load them.

Ads never sit above the first section (see ads.js), so a visitor who never
scrolls or touches the page would not have seen an ad anyway. GA4 will no
longer count visits with no interaction at all.

The same block is in scripts/content_render.py (HEAD_TAGS) and
scripts/build_practice.py, so pipeline pages keep it. After a run, update
the managed_files hashes in content/state.json for pipeline pages
(--update-state does it for pages whose stored hash matched before).

Usage:
  python scripts/fix_bot_guard.py [--dry-run] [--update-state]
Re-running is safe: pages that already have the guard are skipped.
"""
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXCLUDE_DIRS = {"content", "tests", "templates", "seo", "node_modules", "scripts"}
DRY_RUN = "--dry-run" in sys.argv
UPDATE_STATE = "--update-state" in sys.argv

GA_ID = "G-51XLJE4TVH"
MARKER = "bot-guard:"

ADS_PART = ('if(location.hostname!=="www.aspirantdaily.com")return;'
            'add("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7495143337429327",true);'
            'add("/ads.js");')
GUARD_TMPL = (
    '  <script>/* bot-guard: GA4 and AdSense load on the first real interaction, never for automated browsers. '
    'See scripts/fix_bot_guard.py */'
    'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}'
    '(function(){if(navigator.webdriver)return;'
    'var done=false,ev=["scroll","wheel","keydown","pointerdown","pointermove","touchstart"];'
    'function add(src,cors){var s=document.createElement("script");s.async=true;s.src=src;'
    'if(cors)s.crossOrigin="anonymous";document.head.appendChild(s);}'
    'function go(){if(done)return;done=true;'
    'ev.forEach(function(e){removeEventListener(e,go,{passive:true});});'
    'gtag("js",new Date());gtag("config","' + GA_ID + '");'
    'add("https://www.googletagmanager.com/gtag/js?id=' + GA_ID + '");'
    '@ADS@}'
    'ev.forEach(function(e){addEventListener(e,go,{passive:true});});})();</script>'
)
GUARD = GUARD_TMPL.replace("@ADS@", ADS_PART)          # pages with AdSense
GUARD_NO_ADS = GUARD_TMPL.replace("@ADS@", "")         # pages that never had ads (about, contact, ...)

GA_RE = re.compile(
    r'[ \t]*<script async src="https://www\.googletagmanager\.com/gtag/js\?id=' + GA_ID + r'"></script>[ \t]*\r?\n'
    r'[ \t]*<script>\s*window\.dataLayer = window\.dataLayer \|\| \[\];\s*'
    r'function gtag\(\)\s*\{\s*dataLayer\.push\(arguments\);\s*\}\s*'
    r"gtag\('js', new Date\(\)\);\s*gtag\('config', '" + GA_ID + r"'\);\s*</script>"
)
AD_RE = re.compile(
    r'\s*<script>/\* AdSense only on the production host \(not localhost or preview deployments\) \*/'
    r'\(function\(\)\{if\(location\.hostname!=="www\.aspirantdaily\.com"\)return;.*?\}\)\(\);</script>'
)


def file_hash(path):
    # same as content_lib.file_hash: sha256 of the text as written (CRLF kept), first 16 hex digits
    with open(path, "r", encoding="utf-8", newline="") as fh:
        return hashlib.sha256(fh.read().encode("utf-8")).hexdigest()[:16]


def convert(src):
    """Return the page with the guard, or None if its loaders are not recognised."""
    ga = GA_RE.search(src)
    if not ga:
        return None
    rest = src[ga.end():]
    ad = AD_RE.match(rest)
    if ad:                      # usual order: GA4 block, then the AdSense loader
        out = src[:ga.start()] + GUARD + rest[ad.end():]
    else:
        out = src[:ga.start()] + GUARD_NO_ADS + rest
        if len(AD_RE.findall(out)) == 1:    # about, contact, ...: AdSense loader sits earlier in <head>
            out = AD_RE.sub("", out, count=1).replace(GUARD_NO_ADS, GUARD, 1)
    if '<script async src="https://www.googletagmanager.com/gtag/js' in out or "AdSense only on the production host" in out:
        return None
    return out


def main():
    changed, unmatched = [], []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in EXCLUDE_DIRS and not d.startswith(".")]
        for fn in filenames:
            if not fn.endswith(".html"):
                continue
            fp = os.path.join(dirpath, fn)
            rel = os.path.relpath(fp, ROOT).replace("\\", "/")
            with open(fp, "r", encoding="utf-8", newline="") as fh:
                src = fh.read()
            if MARKER in src or "gtag/js" not in src:
                continue
            out = convert(src)
            if out is None:
                unmatched.append(rel)
                continue
            changed.append((rel, fp, out))

    state_path = os.path.join(ROOT, "content", "state.json")
    state = None
    if UPDATE_STATE and os.path.exists(state_path):
        with open(state_path, "r", encoding="utf-8") as fh:
            state = json.load(fh)
    refreshed = 0
    for rel, fp, out in changed:
        before = file_hash(fp)
        if not DRY_RUN:
            with open(fp, "w", encoding="utf-8", newline="") as fh:
                fh.write(out)
            if state is not None and state.get("managed_files", {}).get(rel) == before:
                state["managed_files"][rel] = file_hash(fp)
                refreshed += 1
    if state is not None and not DRY_RUN:
        with open(state_path, "w", encoding="utf-8") as fh:
            json.dump(state, fh, indent=2, ensure_ascii=False)
            fh.write("\n")

    print(("Would change" if DRY_RUN else "Changed") + f" {len(changed)} page(s).")
    if state is not None:
        print(f"Refreshed {refreshed} managed_files hash(es) in content/state.json.")
    if unmatched:
        print(f"Left {len(unmatched)} page(s) with a loader this script doesn't recognise:")
        for r in unmatched:
            print("  " + r)
    return 1 if unmatched else 0


if __name__ == "__main__":
    sys.exit(main())
