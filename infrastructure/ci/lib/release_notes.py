"""The store release note ("What's New") of a release. The notes themselves live in the distribution folder."""
from pathlib import Path
import re

from .versions import version

# One `<version>.txt` per release, written in the release-prep step.
RELEASE_NOTES = Path(__file__).resolve().parents[2] / "deployment/distribution/release-notes"
RELEASE_NOTE_LIMIT = 4000  # App Store Connect's limit for "What's New", in characters


def release_note(version_string, directory=None):
    """The store release note of a release, validated: the `<version>.txt` file in `release-notes/`.

    A missing, empty or over-long note is an error, never a default: the App Store shows this text to every user of
    the update, and it is the one input a machine cannot write. Returned without surrounding blank lines.
    """
    version(version_string)
    path = (RELEASE_NOTES if directory is None else Path(directory)) / (version_string + ".txt")
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        raise ValueError(f"Missing store release note for {version_string}: write infrastructure/deployment/distribution/release-notes/"
                         f"{version_string}.txt (Vietnamese, up to {RELEASE_NOTE_LIMIT} characters) in the release-prep step") from None
    except UnicodeDecodeError:
        raise ValueError(f"Store release note for {version_string} is not valid UTF-8") from None
    text = text.replace("\r\n", "\n").strip()
    if not text:
        raise ValueError(f"Store release note for {version_string} is empty")
    if len(text) > RELEASE_NOTE_LIMIT:
        raise ValueError(f"Store release note for {version_string} has {len(text)} characters; the App Store allows {RELEASE_NOTE_LIMIT}")
    if re.search(r"[\x00-\x08\x0b-\x1f\x7f]", text):
        raise ValueError(f"Store release note for {version_string} contains control characters")
    return text
