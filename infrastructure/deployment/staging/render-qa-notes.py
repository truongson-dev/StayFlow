"""Render a release's QA test list to the HTML fragment shown on the staging index.

    python3 -I -B render-qa-notes.py <qa-notes/X.Y.Z.md>  > fragment.html

deploy.sh runs it on the runner for the tag's own `infrastructure/deployment/staging/qa-notes/X.Y.Z.md`;
up-env.sh wraps the fragment into `public/qa.html` and the index links it. The file is a small
Markdown subset, nothing else is interpreted and every character of text is HTML-escaped:

    ## Heading            ### Sub-heading
    - item                1. numbered item          - [ ] checklist item (checkbox)
      - nested item       (two more spaces of indentation per level)
    blank line            ends a paragraph or a list; other lines are paragraph text
    `code`  **bold**  [text](https://... or a relative path)

A file larger than MAX_BYTES, or one that is not UTF-8, is refused so a broken deploy never starts.
"""
import html
import re
import sys

MAX_BYTES = 256 * 1024
HEADING = re.compile(r"^(#{2,3}) +(.+?) *$")
ITEM = re.compile(r"^( *)(?:(- \[[ xX]\] )|(- )|(\d{1,3}\. ))(.*)$")
INLINE = re.compile(r"`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^\s)]+)\)")
# Links: http(s) or a path without a scheme; anything else (javascript:, data:, ...) stays plain text.
SAFE_URL = re.compile(r"^(?:https?://|[^:]*$)", re.IGNORECASE)


def inline(text):
    """Escape the text, then turn `code`, **bold** and [text](url) into their tags."""
    out, end = [], 0
    for match in INLINE.finditer(text):
        out.append(html.escape(text[end:match.start()]))
        code, bold, label, url = match.groups()
        if code is not None:
            out.append(f"<code>{html.escape(code)}</code>")
        elif bold is not None:
            out.append(f"<b>{html.escape(bold)}</b>")
        elif not SAFE_URL.match(url):
            out.append(html.escape(match.group(0)))
        else:
            out.append(f'<a href="{html.escape(url)}">{html.escape(label)}</a>')
        end = match.end()
    out.append(html.escape(text[end:]))
    return "".join(out)


def render(text):
    out, paragraph = [], []
    lists = []  # open lists, outermost first: "ol", "ul" or "checks"; each has an open <li>

    def close_paragraph():
        if paragraph:
            out.append("<p>" + " ".join(inline(line) for line in paragraph) + "</p>")
            paragraph.clear()

    def close_lists(depth=0):
        while len(lists) > depth:
            kind = lists.pop()
            out.append("</li></ol>" if kind == "ol" else "</li></ul>")

    for raw in text.splitlines():
        line = raw.rstrip()
        heading = HEADING.match(line)
        item = ITEM.match(line)
        if not line.strip():
            close_paragraph()
            close_lists()
        elif heading:
            close_paragraph()
            close_lists()
            level = len(heading.group(1))
            out.append(f"<h{level}>{inline(heading.group(2))}</h{level}>")
        elif item:
            close_paragraph()
            indent, check, _bullet, number, body = item.groups()
            kind = "ol" if number else "checks" if check else "ul"
            depth = min(len(indent) // 2, len(lists))
            close_lists(depth + 1)
            if len(lists) == depth + 1 and lists[-1] != kind:
                close_lists(depth)
            if len(lists) == depth + 1:
                out.append("</li><li>")
            else:
                lists.append(kind)
                out.append({"ol": "<ol><li>", "ul": "<ul><li>", "checks": '<ul class="checks"><li>'}[kind])
            if check:
                checked = " checked" if check[3] in "xX" else ""
                out.append(f'<label><input type="checkbox"{checked}><span>{inline(body)}</span></label>')
            else:
                out.append(inline(body))
        elif lists and raw.startswith("  "):
            out.append(" " + inline(line.strip()))
        else:
            close_lists()
            paragraph.append(line.strip())
    close_paragraph()
    close_lists()
    return "\n".join(out) + "\n"


def main(argv):
    if len(argv) != 2:
        sys.exit("Usage: render-qa-notes.py <qa-notes/X.Y.Z.md>")
    with open(argv[1], "rb") as source:
        data = source.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        sys.exit(f"{argv[1]}: larger than {MAX_BYTES} bytes")
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as error:
        sys.exit(f"{argv[1]}: not UTF-8 ({error})")
    sys.stdout.write(render(text))


if __name__ == "__main__":
    main(sys.argv)
