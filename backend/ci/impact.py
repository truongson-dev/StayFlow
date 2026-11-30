"""Conservative PR integration selection; release/manual and uncertain inputs run everything."""
import io
import os
from pathlib import Path
import re
import subprocess
import tarfile

PREFIX = "com.diid.stayflow."
MAIN = "backend/src/main/kotlin/com/diid/stayflow/"
TEST = "backend/src/test/kotlin/com/diid/stayflow/"
REFERENCE = re.compile(r"\bcom\.diid\.stayflow\.([a-z][a-z0-9_]*)\b(?=\.[A-Za-z_*])")
PACKAGE = re.compile(r"^package\s+([\w.]+)", re.MULTILINE)
HTTP = re.compile(r"\b(?:MockMvc|TestRestTemplate|WebTestClient|RestAssured)\b")


def snapshot(root, ref):
    data = subprocess.check_output(["git", "archive", ref, "backend/src/main/kotlin", "backend/src/test/kotlin"],
                                   cwd=root, stderr=subprocess.DEVNULL)
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        return {member.name: archive.extractfile(member).read().decode("utf-8")
                for member in archive if member.isfile() and member.name.endswith(".kt")}


def owner(path):
    for prefix in (MAIN, TEST):
        if path.startswith(prefix):
            rest = path[len(prefix):].split("/")
            if len(rest) > 1 and rest[0] != "shared":
                return rest[0]
    return None


def select(changed, before, after, catalog):
    """Use both graphs so removing an import/file cannot hide its former dependants."""
    full = lambda reason: {"mode": "full", "reason": reason, "contexts": [],
                           "integration": sorted(catalog["integration"]),
                           "inventoryIntegration": sorted(catalog["integration"])}
    paths = sorted(set(changed))
    if not paths:
        return full("No provable changed inputs")
    if any(owner(path) is None or not path.endswith(".kt") for path in paths):
        return full("Shared, schema, configuration, build or unknown changed input")
    contexts = {owner(path) for path in [*before, *after] if path.startswith(MAIN) and owner(path)}
    seeds = {owner(path) for path in paths}
    if not seeds <= contexts:
        return full("Changed context cannot be resolved")
    graph = {context: set() for context in contexts}
    for revision in (before, after):
        for path, text in revision.items():
            context = owner(path)
            if context not in contexts:
                continue
            package = PACKAGE.search(text)
            if not package or not package[1].startswith(PREFIX + context + ".") and package[1] != PREFIX + context:
                return full("Source path/package mismatch")
            references = set(REFERENCE.findall(text)) - {"shared", context}
            if references - contexts:
                return full("Unresolved context dependency")
            graph[context].update(references)
    affected = set(seeds)
    while True:
        expanded = affected | {context for context, dependencies in graph.items() if dependencies & affected}
        if expanded == affected:
            break
        affected = expanded
    selected = []
    always = []
    for name in catalog["integration"]:
        path = "backend/src/test/kotlin/" + name.replace(".", "/") + ".kt"
        text = after.get(path)
        if text is None:
            return full("Integration inventory cannot be mapped to source")
        context = owner(path)
        # HTTP suites may cross contexts through URLs without importing target types.
        # Keep these and contextless suites until a trustworthy route dependency index exists.
        if context is None or HTTP.search(text):
            selected.append(name)
            always.append(name)
        elif context in affected or set(REFERENCE.findall(text)) & affected or path in paths:
            selected.append(name)
    if not selected:
        return full("No integration test can prove coverage of changed contexts")
    return {"mode": "impacted", "reason": "Reverse dependency closure across base and head source/test references",
            "contexts": sorted(affected), "changed": paths, "alwaysIntegration": sorted(always),
            "integration": sorted(selected), "inventoryIntegration": sorted(catalog["integration"])}


def selection(root: Path, catalog, env=None):
    env = env or os.environ
    full = {"mode": "full", "reason": "Non-PR execution", "contexts": [],
            "integration": sorted(catalog["integration"]),
                           "inventoryIntegration": sorted(catalog["integration"])}
    if (env.get("CI_EVENT", env.get("EVENT")) != "pull_request"
            or env.get("CI_BASE_REF", env.get("BASE", "")).startswith("release/")
            or env.get("CI_BASE_REF", env.get("BASE", "")) == "main"):
        return full
    head = env.get("CI_SOURCE_SHA", env.get("SOURCE_SHA", ""))
    base = env.get("BASE_SHA", "")
    if not all(re.fullmatch(r"[a-fA-F0-9]{40}", value) for value in (head, base)):
        return full | {"reason": "Missing exact base/head SHA"}
    try:
        actual = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
        if actual != head:
            return full | {"reason": "Checkout differs from requested head"}
        merge_base = subprocess.check_output(["git", "merge-base", base, head], cwd=root,
                                            text=True, stderr=subprocess.DEVNULL).strip()
        changed = subprocess.check_output(["git", "diff", "--name-only", "--no-renames", "-z", merge_base, head], cwd=root)
        paths = [os.fsdecode(path) for path in changed.split(b"\0") if path]
        result = select(paths, snapshot(root, merge_base), snapshot(root, head), catalog)
        return result | {"sourceSha": head, "baseSha": base, "mergeBase": merge_base}
    except (subprocess.CalledProcessError, OSError, UnicodeError, tarfile.TarError, ValueError):
        return full | {"reason": "Git history or dependency source is unavailable"}
