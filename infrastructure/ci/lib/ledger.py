"""One app's entry of the distribution ledger, as the production seal records it.

Distribution writes the entries and the seal copies them, so the contract lives here, in neither folder.
"""
import re

from .evidence import HEX64

# Files of each app's ledger version, as infrastructure/deployment/distribution/build.py names them.
APP_FILES = {"extension": ("extension.zip",), "android": ("android.aab", "android.apk"), "ios": ("ios.ipa",)}
APP_KEY = re.compile(r"[0-9]+\.[0-9]+\.[0-9]+-[0-9.]+")


def text(value):
    """Match patterns only against strings; anything else simply fails validation."""
    return value if isinstance(value, str) else ""


def validate_app(app, entry):
    """One app's ledger entry: the manifest hash and every file hash the store upload must match."""
    if not isinstance(entry, dict) or entry.get("app") != app or not APP_KEY.fullmatch(text(entry.get("key"))):
        raise ValueError(f"Sealed {app} entry has no valid identity")
    if entry.get("ledger") != f"stayflow-distribution-{app}/{entry['key']}":
        raise ValueError(f"Sealed {app} entry names another ledger location")
    if not HEX64.fullmatch(text(entry.get("manifest_sha256"))):
        raise ValueError(f"Sealed {app} entry has no manifest hash")
    files = entry.get("files")
    if not isinstance(files, dict) or set(files) != set(APP_FILES[app]) \
            or not all(isinstance(value, str) and HEX64.fullmatch(value) for value in files.values()):
        raise ValueError(f"Sealed {app} entry must list exactly {', '.join(APP_FILES[app])} with sha256")
    for field in ("version", "build"):
        if not isinstance(entry.get(field), str) or not entry[field]:
            raise ValueError(f"Sealed {app} entry has no {field}")
    return entry
