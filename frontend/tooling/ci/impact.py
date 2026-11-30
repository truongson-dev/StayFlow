"""Conservative PR impact metadata. Unknown inputs expand coverage; they never disappear."""
import json
import re
from pathlib import Path

from policy import APPS, ROOT, package_affected, relevant

BUSINESS = APPS
# Contexts have consumers beyond direct imports (tasks, notifications, balances).
# Keep all business apps until a narrower end-to-end boundary is reviewed.
# Support stays global: the public Website submits support/trial-requests.
BUSINESS_CONTEXTS = frozenset((
    "property", "booking", "guest", "staff", "task", "communication", "notification",
    "analytic", "pricing", "billing", "finance", "inventory", "einvoice", "reporting",
    "agency",
))
TEST_FILE = re.compile(r"\.test\.(?:ts|tsx|mjs)$")
BACKEND_CONTEXT = re.compile(r"^backend/src/main/kotlin/com/diid/stayflow/([^/]+)/")


def catalog():
    return json.loads(Path(__file__).with_name("test-portfolio.json").read_text())


def full_selection(apps=APPS, reason="full-validation", source_sha="", base_sha=""):
    return {"version": 1, "mode": "full", "apps": list(apps), "lanes": {},
            "native": "mobile" in apps, "reasons": [reason],
            "sourceSha": source_sha, "baseSha": base_sha}


def select_impact(paths, root=ROOT, source_sha="", base_sha="", deleted=(), added=()):
    paths = tuple(paths)
    suites = catalog()
    rules = json.loads(Path(__file__).with_name("impact-rules.json").read_text())
    selected, lanes, reasons = set(), {"small": None}, []
    native = False
    deleted = set(deleted)
    added = set(added)

    def add_lane(lane, files=None):
        if lane not in suites or suites[lane]["tier"] == "diagnostic":
            raise ValueError(f"Invalid impact mapping lane: {lane}")
        if files is not None:
            known = set(suites[lane]["files"] + suites[lane].get("fullFiles", []))
            if not files or not set(files) <= known:
                raise ValueError(f"Invalid impact mapping files: {lane}")
        if lane not in lanes:
            lanes[lane] = None if files is None else sorted(set(files))
        elif lanes[lane] is not None:
            lanes[lane] = None if files is None else sorted(set(lanes[lane]) | set(files))

    def expand(apps, reason):
        nonlocal native
        selected.update(apps)
        native |= "mobile" in apps
        for lane, entry in suites.items():
            if entry["tier"] != "diagnostic" and set(entry["apps"]) & set(apps):
                add_lane(lane)
        reasons.append(reason)

    for path in sorted(set(filter(None, paths))):
        if not relevant(path):
            continue
        # Test code has no runtime consumers. Test resources may seed live fixtures,
        # so only source test code is excluded, not the entire src/test directory.
        if path.startswith(("backend/src/test/kotlin/", "backend/src/test/java/")):
            reasons.append("backend-test-only:" + path)
            continue
        if path.startswith("backend/"):
            match = BACKEND_CONTEXT.match(path)
            apps = BUSINESS if match and match[1] in BUSINESS_CONTEXTS else APPS
            expand(apps, "backend-context:" + (match[1] if match else "global"))
            continue
        relative = path.removeprefix("frontend/")
        if TEST_FILE.search(path):
            owners = [(lane, entry) for lane, entry in suites.items()
                      if relative in entry["files"] + entry.get("fullFiles", [])]
            if len(owners) == 1 and path not in deleted and path not in added and owners[0][1]["tier"] != "diagnostic":
                lane, entry = owners[0]
                selected.update(entry["apps"])
                add_lane(lane, [relative])
                reasons.append("boundary-test:" + relative)
                continue
            if (not owners and path not in deleted and path not in added
                    and relative.startswith(("app/", "packages/"))
                    and not re.search(r"-(?:browser|live)\.test\.", relative)):
                selected.update(package_affected([path], root))
                reasons.append("small-test:" + relative)
                continue
            # New/unregistered, deleted and diagnostic tests retain their
            # whole owning app; deleted/unknown tooling cannot lose coverage.
            expand(package_affected([path], root), "unmapped-test:" + relative)
            continue
        rule = next((entry for entry in rules if any(path.startswith(prefix) for prefix in entry["prefixes"])), None)
        if rule and path not in deleted:
            apps = rule["apps"]
            if not apps or any(app not in APPS for app in apps):
                raise ValueError("Invalid impact mapping apps")
            selected.update(apps)
            native |= "mobile" in apps
            for lane, files in rule["lanes"].items():
                add_lane(lane, files)
            reasons.append("feature:" + rule["name"])
        else:
            expand(package_affected([path], root), "fallback:" + path)
    full_files = {"frontend/" + file for entry in suites.values() for file in entry.get("fullFiles", [])}
    if full_files.intersection(paths):
        return full_selection([app for app in APPS if app in selected],
                              "release-only-test-changed", source_sha, base_sha)
    return {"version": 1, "mode": "impact", "apps": [app for app in APPS if app in selected],
            "lanes": lanes, "native": native, "reasons": sorted(set(reasons)),
            "sourceSha": source_sha, "baseSha": base_sha}
