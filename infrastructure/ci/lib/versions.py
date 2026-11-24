"""Release and rc-tag grammar. One name per distinct rule; callers pick the one they enforce."""
import re

# A version is major.minor.patch. The three rc patterns below are DIFFERENT rules that grew apart; each caller keeps
# the one it always enforced until the owner picks a single grammar.
RC_TAG = re.compile(r"v(\d+)\.(\d+)\.(\d+)-rc\.([1-9]\d*)")  # backend pin: Unicode digits, leading zeros, any length
RC_TAG_ASCII = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+-rc\.[1-9][0-9]*")  # frontend release labels, staging.yaml
RC_TAG_BOUNDED = re.compile(  # staging fetch-release and lib.sh: the tag becomes a file name, so bounded
    r"v(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})-rc\.([1-9][0-9]{0,3})")

RELEASE_VERSION = re.compile(r"(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})")  # prod seal
RELEASE_REF = re.compile(r"refs/heads/release/v(" + RELEASE_VERSION.pattern + r")")

# Staging CFBundleVersion `<production buildNumber - 1>.<run number>`; production builds are bare integers.
STAGING_BUILD = re.compile(r"[1-9][0-9]{0,8}\.[1-9][0-9]{0,8}")
# Android versionCode is the CI run number (distribution core.py android_version_code).
VERSION_CODE = re.compile(r"[1-9][0-9]{0,9}")

SEMVER = re.compile(r"[0-9]+\.[0-9]+\.[0-9]+")


def version(value):
    """major.minor.patch as a comparable tuple of ints."""
    if not SEMVER.fullmatch(value):
        raise ValueError("Expected numeric major.minor.patch version")
    return tuple(map(int, value.split(".")))
