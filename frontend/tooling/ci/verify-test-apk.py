"""Verify CI APK URLs and ABI, allowing only the exact public document links."""
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

FIXTURE_URL = "http://127.0.0.1:18781"
PRODUCTION_ORIGIN = "https://room.diid.vn"
PRIVACY_URL = PRODUCTION_ORIGIN + "/landing-page/chinh-sach-bao-mat"
# Settings and sign-in open these public pages; app/mobile/src/shared/platform/public-documents.ts.
PUBLIC_URLS = {
    PRIVACY_URL,
    PRODUCTION_ORIGIN + "/landing-page/dieu-khoan-su-dung",
    PRODUCTION_ORIGIN + "/landing-page/huong-dan-su-dung/ung-dung-nhan-vien",
}


def read_string_table(lines):
    expected = None
    for line in lines:
        count = re.fullmatch(r"\s*String count: (\d+)\s*", line)
        if count:
            expected = int(count[1])
        if line.strip() == "Global String Table:":
            break
    else:
        raise ValueError("Missing Hermes string table")
    strings = []
    for line in lines:
        if not line.strip():
            break
        entry = re.fullmatch(r"[si]\d+\[[^\]]+\](?: #[0-9A-Fa-f]+)?: (.*)\n?", line)
        if not entry:
            raise ValueError("Unexpected Hermes string table entry")
        strings.append(entry[1])
    if expected is None or len(strings) != expected:
        raise ValueError("Incomplete Hermes string table")
    return strings


def verify_strings(strings):
    if FIXTURE_URL not in strings:
        raise ValueError("Missing fixture URL")
    # Hermes can share storage between a short origin and a longer URL.
    # Inspect each decoded literal instead of deleting bytes from the bundle.
    if any(PRODUCTION_ORIGIN in value and value not in PUBLIC_URLS for value in strings):
        raise ValueError("Production URL in test bundle outside the public documents")


def inspect_bundle(bundle, compiler):
    with tempfile.TemporaryDirectory(prefix="stayflow-apk-inspect-") as directory:
        path = Path(directory) / "bundle.hbc"
        path.write_bytes(bundle)
        with tempfile.TemporaryFile(mode="w+") as errors:
            process = subprocess.Popen([compiler, "-dump-bytecode", str(path)],
                                       stdout=subprocess.PIPE, stderr=errors, text=True)
            try:
                return read_string_table(iter(process.stdout))
            finally:
                # Only the string table is needed; avoid dumping every function.
                process.stdout.close()
                if process.poll() is None:
                    process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


def verify_apk(path, compiler):
    with ZipFile(path) as apk:
        verify_strings(inspect_bundle(apk.read("assets/index.android.bundle"), compiler))
        abis = {name.split("/")[1] for name in apk.namelist() if name.startswith("lib/")}
        if abis != {"x86_64"}:
            raise ValueError("Unexpected ABI")


if __name__ == "__main__":
    verify_apk(sys.argv[1], sys.argv[2])
    print("Test APK fixture URL, public document links and ABI checks passed")
