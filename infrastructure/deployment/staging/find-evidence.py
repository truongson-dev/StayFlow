"""Find the backend CI record for a tag checkout; staging never builds or tests the backend itself.

    python3 -B find-evidence.py <tag checkout>

The record, its 24h freshness rule and the image check all come from the TAG's own
backend/ci code, so staging accepts exactly what CI Backend published for that source.
Writes sha, image, ci_run_url and ci_validated_at to GITHUB_OUTPUT (through the staging checkout's lib).
"""
import inspect
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib import outputs  # noqa: E402

# The tag brings its own CI code, including its own copy of lib (a tag older than lib has none): drop the staging one.
for name in [name for name in sys.modules if name == "lib" or name.startswith("lib.")]:
    del sys.modules[name]
sys.path.remove(str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
source = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(source / "backend/ci"))
import evidence  # noqa: E402
import policy  # noqa: E402

sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=source, text=True).strip()
identity = policy.fingerprint("HEAD", cwd=source)
rejected = []
# Older tags carry an older find_record without diagnostics; they still resolve evidence the old way.
found = (evidence.find_record(identity, rejected) if "rejected" in inspect.signature(evidence.find_record).parameters
         else evidence.find_record(identity))
if not found:
    hours = policy.MAX_AGE_SECONDS // 3600
    why = ("\n".join("  refused " + reason for reason in rejected) if rejected
           else f"  no CI Backend record exists for this fingerprint in the last {hours}h")
    sys.exit(f"No usable CI Backend record for this tag (fingerprint {identity}):\n{why}\n"
             "Records come from a pull request develop -> release/**, a push to release/**, or a manual CI Backend "
             f"run on the release branch, and stay usable for {hours}h. A tag whose backend inputs differ from the "
             "release head needs a fresh tag on the head; otherwise rerun CI Backend on the release branch, then rerun Staging.")
proof, record = found
evidence.verify_image(record["image"])
outputs.write(sha=sha, image=record["image"], ci_run_url=record["run_url"], ci_validated_at=record["validated_at"])
print(f"Tag {sha} -> {record['image']} (CI {record['run_url']}, {proof})")
