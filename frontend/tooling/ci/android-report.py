"""Require executed Android JVM tests; missing, skipped or failed tests block CI."""
from pathlib import Path
import sys
from defusedxml import ElementTree as ET

EXPECTED = {
    "elapsedRealtimeUsesAndroidMonotonicClock",
    "batteryOptimizationStateIsForwardedToJavaScript",
    "voiceServiceIsPrivateAndUsesMediaPlayback",
    "voicePermissionsArePresentInMergedManifest",
    "retryAfterIsBoundedByMonotonicLease",
    "backoffGrowsAndResetStartsANewSession",
    "onlyTransientStatusesAreRetried",
}

def verify(directory):
    reports = list(Path(directory).glob("TEST-*.xml"))
    if not reports:
        raise ValueError("Missing Robolectric JUnit reports")
    executed = set()
    for report in reports:
        xml = report.read_text()
        root = ET.fromstring(xml, forbid_dtd=True, forbid_entities=True, forbid_external=True)
        if any(list(root.iter(tag)) for tag in ("failure", "error", "skipped")):
            raise ValueError("Android JVM tests failed or were skipped")
        for case in root.iter("testcase"):
            if case.get("classname") == "com.diid.stayflow.VoiceAndroidTest":
                executed.add(case.get("name", "").split("[", 1)[0])
    if not EXPECTED.issubset(executed):
        raise ValueError("Required Robolectric cases did not execute: " + ", ".join(sorted(EXPECTED-executed)))
    return len(executed)

if __name__ == "__main__":
    print(f"Verified {verify(sys.argv[1])} Android JVM tests; device UI E2E is outside this suite.")
