"""CI Deployment plan: write `inherited=true|false` to $GITHUB_OUTPUT when develop or the previous release run already validated this change."""
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib import outputs  # noqa: E402
from lib.policy import inherits_develop_validation  # noqa: E402
from lib.release_sync import validated_parent  # noqa: E402

inherited = bool(validated_parent(os.environ)) or inherits_develop_validation(os.environ, ("push", "workflow_dispatch"))
outputs.write(inherited=inherited)
print(f"Existing validation inherited: {inherited}")
