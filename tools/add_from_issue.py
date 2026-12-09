"""Add a painting from a "New painting" issue (run by .github/workflows/add-painting.yml).

Reads the issue form from the GitHub event, downloads the attached photo,
cleans it up with prepare_painting.py, appends it to paintings.js and bumps
the cache version in index.html. Writes number/title/slug to $GITHUB_OUTPUT.
"""
import json, os, re, subprocess, sys, tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from prepare_painting import ROOT, prepare  # noqa: E402


def form_fields(body):
    """Issue forms render as '### Label' followed by the answer."""
    fields, label = {}, None
    for line in body.splitlines():
        m = re.match(r"^###\s+(.+?)\s*$", line)
        if m:
            label = m.group(1).strip().lower()
            fields[label] = []
        elif label:
            fields[label].append(line)
    out = {}
    for k, v in fields.items():
        text = "\n".join(v).strip()
        out[k] = "" if text == "_No response_" else text
    return out


def slugify(text):
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:50] or "painting"


def main():
    event = json.load(open(os.environ["GITHUB_EVENT_PATH"]))
    f = form_fields(event["issue"]["body"] or "")

    title = re.sub(r"\s+", " ", f.get("title", "")).strip()[:80]
    if not title:
        sys.exit("The form has no title.")
    urls = re.findall(r"https://[^\s)\"'<>]+", f.get("photo", ""))
    if not urls:
        sys.exit("No photo found. Attach the photo in the Photo box.")

    # Download the photo. curl drops the token when GitHub redirects to its file storage.
    tmp = os.path.join(tempfile.mkdtemp(), "photo")
    cmd = ["curl", "-sSfL", "--max-filesize", "40000000", "-o", tmp]
    if urls[0].startswith("https://github.com/") and os.environ.get("GH_TOKEN"):
        cmd += ["-H", f"Authorization: token {os.environ['GH_TOKEN']}"]
    subprocess.run(cmd + [urls[0]], check=True)

    # A unique file name from the title
    base = slugify(title)
    slug, n = base, 2
    while os.path.exists(os.path.join(ROOT, "images", "paintings", f"{slug}.jpg")):
        slug, n = f"{base}-{n}", n + 1

    w, h = prepare(tmp, slug)

    # Append to paintings.js (json.dumps keeps quotes and accents safe)
    entry = {"file": f"images/paintings/{slug}.jpg", "thumb": f"images/paintings/{slug}-sm.jpg", "w": w, "h": h, "title": title}
    for key in ("description", "medium", "size", "year"):
        if f.get(key):
            entry[key] = re.sub(r"\s+", " ", f[key]).strip()[:300]
    js_path = os.path.join(ROOT, "paintings.js")
    js = open(js_path, encoding="utf-8").read()
    end = js.rindex("];")
    parts = ", ".join(f"{k}: {json.dumps(v, ensure_ascii=False)}" for k, v in entry.items())
    js = js[:end].rstrip() + f"\n  {{ {parts} }},\n" + js[end:]
    open(js_path, "w", encoding="utf-8").write(js)
    number = len(re.findall(r"^\s*\{\s*file:", js, re.M))

    # New cache version so browsers fetch the updated list
    html_path = os.path.join(ROOT, "index.html")
    html = open(html_path, encoding="utf-8").read()
    stamp = event["issue"]["created_at"].replace("-", "").replace(":", "").replace("T", "")[:14]
    html = re.sub(r"\?v=[0-9A-Za-z]+", f"?v={stamp}", html)
    open(html_path, "w", encoding="utf-8").write(html)

    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as out:
        out.write(f"slug={slug}\nnumber={number}\n")
    print(f"Added #{number}: {title} ({slug}, {w}x{h})")


if __name__ == "__main__":
    main()
