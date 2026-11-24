"""App Store review lifecycle of the production iOS build, against a stateful fake of App Store Connect."""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
import urllib.parse as parse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_store_release as store
import core
import publish

NOTE = "Sửa lỗi và cải thiện hiệu năng.\nThêm màn hình mới."
ASC = {"ASC_KEY_ID": "KEY1234567", "ASC_ISSUER_ID": "issuer-id", "ASC_PRIVATE_KEY": "pem"}
MANIFEST = {"app": "ios", "key": "0.1.13-14", "version": "0.1.13", "build": "14", "source": "a" * 40, "fingerprint": "f",
            "files": {"ios.ipa": "e" * 64}}
RECEIPT = {**MANIFEST, "state": "uploaded-processing-pending"}


class Ledger:
    """Write-once files by (key, name) like the Gitea package ledger, and the newest receipt."""
    def __init__(self, receipt=RECEIPT):
        self.files = {(MANIFEST["key"], "manifest.json"): core.encode(MANIFEST)}
        self.receipt = receipt

    def read(self, key, name):
        return self.files.get((key, name))

    def put(self, key, name, value):
        if self.files.get((key, name), value) != value:
            raise ValueError("Immutable artifact collision")
        self.files[(key, name)] = value

    def previous(self):
        return self.receipt


class AppStoreConnect:
    """The slice of App Store Connect this lane talks to. A mutation can be made to fail before or after it applies."""
    def __init__(self, processing="VALID", encryption=False, versions=()):
        self.builds = [] if processing is None else [{"id": "b1", "attributes": {
            "version": "14", "processingState": processing, "usesNonExemptEncryption": encryption}}]
        self.versions = {}
        self.localizations = {}
        self.submissions = {}
        self.items = {}
        self.mutations = []
        self.fail = None  # (mutation number, "before" | "after")
        for version in versions:
            self.add_version(**version)

    def add_version(self, version="0.1.13", state="PREPARE_FOR_SUBMISSION", build=None, release_type="AFTER_APPROVAL", old_key=False):
        identifier = "v" + str(len(self.versions) + 1)
        self.versions[identifier] = {"version": version, "state": state, "build": build, "releaseType": release_type,
                                     "old_key": old_key}
        self.localizations[identifier] = {"l-vi-" + identifier: {"locale": "vi", "whatsNew": None},
                                          "l-en-" + identifier: {"locale": "en-US", "whatsNew": None}}
        return identifier

    def attributes(self, version):
        key = "appStoreState" if version["old_key"] else "appVersionState"
        return {"versionString": version["version"], key: version["state"], "releaseType": version["releaseType"]}

    def http(self, url, token=None, data=None, content_type="application/json", method=None):
        method = method or ("POST" if data is not None else "GET")
        path = parse.urlsplit(url).path.removeprefix("/v1")
        query = parse.parse_qs(parse.urlsplit(url).query)
        payload = json.loads(data)["data"] if data else None
        if method == "GET":
            return self.read(path, query)
        self.mutations.append((method, path))
        number = len(self.mutations)
        failing = self.fail and self.fail[0] == number
        if failing and self.fail[1] == "before":
            raise publish.StoreApiError(500, "UNSPECIFIED")
        answer = self.write(method, path, payload)
        if failing:
            raise publish.StoreApiError(503, "UNSPECIFIED")
        return answer

    def read(self, path, query):
        if path == "/apps":
            return {"data": [{"id": "6000", "attributes": {"bundleId": "com.diid.stayflow"}}]}
        if path == "/builds":
            return {"data": self.builds}
        if path == "/apps/6000/appStoreVersions":
            rows = [(identifier, version) for identifier, version in self.versions.items()
                    if version["version"] == query["filter[versionString]"][0]]
            return {"data": [{"id": identifier, "attributes": self.attributes(version),
                              "relationships": {"build": {"data": None if version["build"] is None else
                                                          {"type": "builds", "id": version["build"]}}}}
                             for identifier, version in rows],
                    "included": [{"type": "builds", "id": b["id"], "attributes": {"version": b["attributes"]["version"]}}
                                 for b in self.builds]}
        if path.endswith("/appStoreVersionLocalizations"):
            identifier = path.split("/")[2]
            return {"data": [{"id": key, "attributes": dict(value)} for key, value in self.localizations[identifier].items()]}
        if path == "/apps/6000/reviewSubmissions":
            open_ = {key: value for key, value in self.submissions.items() if value["state"] == "READY_FOR_REVIEW"}
            return {"data": [{"id": key, "relationships": {"items": {"data": [
                        {"type": "reviewSubmissionItems", "id": item} for item, held in self.items.items() if held["submission"] == key]}}}
                             for key in open_],
                    "included": [{"type": "reviewSubmissionItems", "id": item, "relationships": {"appStoreVersion": {
                        "data": {"type": "appStoreVersions", "id": held["version"]}}}}
                                 for item, held in self.items.items() if held["submission"] in open_]}
        raise AssertionError(f"unexpected GET {path}")

    def write(self, method, path, payload):
        if (method, path) == ("POST", "/appStoreVersions"):
            attributes = payload["attributes"]
            assert (attributes["platform"], attributes["releaseType"]) == ("IOS", "AFTER_APPROVAL")
            assert payload["relationships"]["app"]["data"] == {"type": "apps", "id": "6000"}
            return {"data": {"id": self.add_version(attributes["versionString"])}}
        if method == "PATCH" and path.startswith("/appStoreVersionLocalizations/"):
            for localizations in self.localizations.values():
                if path.split("/")[2] in localizations:
                    localizations[path.split("/")[2]]["whatsNew"] = payload["attributes"]["whatsNew"]
            return {}
        if method == "PATCH" and path.endswith("/relationships/build"):
            assert payload["type"] == "builds"
            self.versions[path.split("/")[2]]["build"] = payload["id"]
            return {}
        if method == "PATCH" and path.startswith("/appStoreVersions/"):
            self.versions[path.split("/")[2]]["releaseType"] = payload["attributes"]["releaseType"]
            return {}
        if (method, path) == ("POST", "/reviewSubmissions"):
            assert payload["attributes"] == {"platform": "IOS"}
            identifier = "s" + str(len(self.submissions) + 1)
            self.submissions[identifier] = {"state": "READY_FOR_REVIEW"}
            return {"data": {"id": identifier}}
        if (method, path) == ("POST", "/reviewSubmissionItems"):
            submission = payload["relationships"]["reviewSubmission"]["data"]["id"]
            identifier = payload["relationships"]["appStoreVersion"]["data"]["id"]
            if self.builds[0]["attributes"]["usesNonExemptEncryption"] is not False:
                raise publish.StoreApiError(409, "ENTITY_ERROR")
            self.items["i" + str(len(self.items) + 1)] = {"submission": submission, "version": identifier}
            self.versions[identifier]["state"] = "READY_FOR_REVIEW"
            return {}
        if method == "PATCH" and path.startswith("/reviewSubmissions/"):
            identifier = path.split("/")[2]
            assert payload["attributes"] == {"submitted": True}
            self.submissions[identifier]["state"] = "WAITING_FOR_REVIEW"
            for held in self.items.values():
                if held["submission"] == identifier:
                    self.versions[held["version"]]["state"] = "WAITING_FOR_REVIEW"
            return {}
        raise AssertionError(f"unexpected {method} {path}")


class Case(unittest.TestCase):
    def setUp(self):
        self.clock = [0]
        self.pauses = []
        self.announced = []
        patches = [patch.dict(os.environ, ASC, clear=True),
                   patch.object(publish, "asc_token", return_value="asc-jwt"),
                   patch.object(store, "pause", side_effect=self.pause), patch.object(store, "now", side_effect=lambda: self.clock[0]),
                   patch.object(store, "announce", side_effect=self.announce)]
        for item in patches:
            item.start()
            self.addCleanup(item.stop)
        self.asc = None
        self.ledger = Ledger()
        self.on_poll = None

    def pause(self, seconds):
        self.pauses.append(seconds)
        self.clock[0] += seconds
        if self.on_poll:
            self.on_poll(len(self.pauses))

    def announce(self, app, receipt):
        self.announced.append((app, receipt["version"], receipt["build"]))
        return "published"

    def connect(self, **kwargs):
        self.asc = AppStoreConnect(**kwargs)
        for module in (publish, store):
            patcher = patch.object(module, "http", side_effect=self.asc.http)
            patcher.start()
            self.addCleanup(patcher.stop)
        return self.asc

    def advance(self, ledger=None):
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            result = store.advance(ledger or self.ledger, RECEIPT, NOTE)
        self.printed = printed.getvalue()
        return result


class SubmissionTests(Case):
    def assert_submitted(self, asc):
        """The end state every path must reach, exactly once."""
        self.assertEqual(len(asc.versions), 1)
        [version] = asc.versions.values()
        self.assertEqual((version["state"], version["build"], version["releaseType"]), ("WAITING_FOR_REVIEW", "b1", "AFTER_APPROVAL"))
        self.assertEqual([item["whatsNew"] for item in next(iter(asc.localizations.values())).values()], [NOTE, NOTE])
        self.assertEqual(len(asc.submissions), 1)
        self.assertEqual(len(asc.items), 1)
        self.assertEqual(asc.submissions["s1"]["state"], "WAITING_FOR_REVIEW")

    def test_a_fresh_submission_creates_fills_attaches_and_sends_the_version_once(self):
        asc = self.connect()
        result = self.advance()
        self.assert_submitted(asc)
        self.assertEqual([call for call in asc.mutations if call[0] == "POST"],
                         [("POST", "/appStoreVersions"), ("POST", "/reviewSubmissions"), ("POST", "/reviewSubmissionItems")])
        self.assertEqual(result["state"], "submitted-for-review")
        self.assertEqual(result["notice"], "awaiting-app-store-release")
        self.assertEqual(self.announced, [])
        # Evidence is write-once, deterministic and carries the hash of the note, never Apple's ids.
        evidence = json.loads(self.ledger.read("0.1.13-14", store.SUBMITTED))
        self.assertEqual(evidence["state"], "submitted-for-review")
        self.assertEqual(evidence["release_note_sha256"], hashlib.sha256(NOTE.encode()).hexdigest())
        self.assertNotIn(store.RELEASED, [name for _, name in self.ledger.files])
        self.assertIn("::notice::", self.printed)

    def test_the_version_is_created_for_automatic_release_after_approval(self):
        asc = self.connect()
        self.advance()
        # The fake asserts platform IOS, releaseType AFTER_APPROVAL and the app relationship on the POST.
        self.assertEqual(asc.mutations[0], ("POST", "/appStoreVersions"))

    def test_a_rerun_after_any_failed_step_continues_without_duplicating_anything(self):
        fresh = self.connect()
        self.advance()
        total = len(fresh.mutations)
        self.assertEqual(total, 7)
        for number in range(1, total + 1):
            for when in ("before", "after"):
                with self.subTest(mutation=fresh.mutations[number - 1], when=when):
                    self.setUp()
                    asc = self.connect()
                    asc.fail = (number, when)
                    with contextlib.suppress(RuntimeError):
                        self.advance()
                    asc.fail = None
                    result = self.advance()
                    self.assert_submitted(asc)
                    self.assertEqual(result["state"], "submitted-for-review")
                    self.assertIn("app-store-submitted.json", [name for _, name in self.ledger.files])

    def test_a_failed_step_names_itself_and_only_leaks_the_provider_enum(self):
        asc = self.connect()
        asc.fail = (4, "before")
        with self.assertRaisesRegex(RuntimeError, r"build attachment failed \(HTTP 500, UNSPECIFIED\).*rerun") as raised:
            self.advance()
        self.assertNotIn("asc-jwt", str(raised.exception))
        self.assertNotIn("app-store-submitted.json", [name for _, name in self.ledger.files])

    def test_a_rerun_after_submission_asks_apple_nothing_that_mutates(self):
        asc = self.connect()
        self.advance()
        before = len(asc.mutations)
        self.advance()
        self.assertEqual(len(asc.mutations), before)

    def test_versions_already_in_review_or_released_are_already_done(self):
        for state, key in (("WAITING_FOR_REVIEW", False), ("IN_REVIEW", True), ("PENDING_APPLE_RELEASE", False),
                           ("READY_FOR_DISTRIBUTION", False), ("READY_FOR_SALE", True)):
            with self.subTest(state=state):
                self.setUp()
                asc = self.connect(versions=[dict(state=state, build="b1", old_key=key)])
                result = self.advance()
                self.assertEqual(asc.mutations, [])
                self.assertEqual(result["state"], "released" if state.startswith("READY_FOR") else "submitted-for-review")

    def test_a_version_waiting_for_a_manual_release_is_done_but_turns_the_run_red(self):
        asc = self.connect(versions=[dict(state="PENDING_DEVELOPER_RELEASE", build="b1")])
        with self.assertRaisesRegex(ValueError, "PENDING_DEVELOPER_RELEASE.*manual"):
            self.advance()
        self.assertEqual(asc.mutations, [])
        # The submission itself is recorded, so a later release by the developer still gets its notice.
        self.assertIn("app-store-submitted.json", [name for _, name in self.ledger.files])

    def test_a_version_in_review_with_another_build_is_refused(self):
        asc = self.connect(versions=[dict(state="WAITING_FOR_REVIEW", build="b0")])
        with self.assertRaisesRegex(ValueError, "no replacement"):
            self.advance()
        self.assertEqual(asc.mutations, [])

    def test_rejected_and_developer_states_stop_with_apples_state_before_any_change(self):
        for state in ("REJECTED", "METADATA_REJECTED", "DEVELOPER_REJECTED", "INVALID_BINARY", "WAITING_FOR_EXPORT_COMPLIANCE"):
            with self.subTest(state=state):
                self.setUp()
                asc = self.connect(versions=[dict(state=state, build="b1")])
                with self.assertRaisesRegex(ValueError, state):
                    self.advance()
                self.assertEqual(asc.mutations, [])
                self.assertNotIn("app-store-submitted.json", [name for _, name in self.ledger.files])

    def test_an_unknown_state_is_never_guessed(self):
        asc = self.connect(versions=[dict(state="SOMETHING_NEW")])
        with self.assertRaisesRegex(ValueError, "unrecognized version state SOMETHING_NEW"):
            self.advance()
        self.assertEqual(asc.mutations, [])

    def test_an_open_version_with_a_manual_release_type_is_set_to_release_after_approval(self):
        asc = self.connect(versions=[dict(release_type="MANUAL")])
        self.advance()
        self.assertIn(("PATCH", "/appStoreVersions/v1"), asc.mutations)
        self.assert_submitted(asc)

    def test_an_open_version_with_another_build_gets_the_processed_build(self):
        asc = self.connect(versions=[dict(build="b0")])
        self.advance()
        self.assert_submitted(asc)

    def test_every_localization_receives_the_note_and_none_means_stop(self):
        asc = self.connect(versions=[dict()])
        asc.localizations["v1"] = {}
        with self.assertRaisesRegex(ValueError, "no localization"):
            self.advance()

    def test_a_note_already_on_a_localization_is_not_written_again(self):
        asc = self.connect(versions=[dict()])
        asc.localizations["v1"]["l-vi-v1"]["whatsNew"] = NOTE
        self.advance()
        self.assertEqual([call for call in asc.mutations if call[0] == "PATCH" and "Localizations" in call[1]],
                         [("PATCH", "/appStoreVersionLocalizations/l-en-v1")])

    def test_an_unsent_review_submission_of_ours_is_reused_and_a_foreign_one_is_refused(self):
        asc = self.connect(versions=[dict(state="READY_FOR_REVIEW", build="b1")])
        asc.submissions["s1"] = {"state": "READY_FOR_REVIEW"}
        asc.items["i1"] = {"submission": "s1", "version": "v1"}
        self.advance()
        self.assertEqual([call for call in asc.mutations if call[0] == "POST"], [])
        self.assertEqual(asc.submissions["s1"]["state"], "WAITING_FOR_REVIEW")
        self.setUp()
        asc = self.connect(versions=[dict(), dict(version="0.1.12", state="READY_FOR_REVIEW")])
        asc.submissions["s1"] = {"state": "READY_FOR_REVIEW"}
        asc.items["i1"] = {"submission": "s1", "version": "v2"}
        with self.assertRaisesRegex(ValueError, "holds other items"):
            self.advance()
        self.assertNotIn(("PATCH", "/reviewSubmissions/s1"), asc.mutations)

    def test_two_versions_of_the_same_name_are_not_guessed_between(self):
        self.connect(versions=[dict(), dict()])
        with self.assertRaisesRegex(ValueError, "lists 2 iOS versions"):
            self.advance()

    def test_a_receipt_that_is_not_the_verified_ios_upload_is_refused(self):
        self.connect()
        for receipt in (dict(RECEIPT, app="android"), dict(RECEIPT, state="uploaded-track"), dict(RECEIPT, fingerprint="other")):
            with self.subTest(receipt=receipt), self.assertRaises(ValueError):
                store.advance(self.ledger, receipt, NOTE)
        self.assertEqual(self.asc.mutations, [])


class ProcessingTests(Case):
    def test_it_waits_for_apple_to_finish_processing_and_then_continues(self):
        asc = self.connect(processing="PROCESSING")
        def finish(poll):
            asc.builds[0]["attributes"]["processingState"] = "VALID" if poll >= 3 else "PROCESSING"
        self.on_poll = finish
        result = self.advance()
        self.assertEqual(self.pauses, [60, 60, 60])
        self.assertEqual(result["state"], "submitted-for-review")

    def test_a_build_that_is_not_listed_yet_is_waited_for_too(self):
        asc = self.connect(processing=None)
        def appear(poll):
            if poll == 2:
                asc.builds.append({"id": "b1", "attributes": {"version": "14", "processingState": "VALID",
                                                              "usesNonExemptEncryption": False}})
        self.on_poll = appear
        self.assertEqual(self.advance()["state"], "submitted-for-review")

    def test_the_wait_is_bounded_and_nothing_is_changed_when_it_runs_out(self):
        asc = self.connect(processing="PROCESSING")
        with self.assertRaisesRegex(RuntimeError, "within 45 minutes.*upload stands.*rerun"):
            self.advance()
        self.assertEqual(sum(self.pauses), 45 * 60)
        self.assertEqual(asc.mutations, [])
        self.assertEqual([name for _, name in self.ledger.files], ["manifest.json"])
        # The rerun finds the processed build and goes on.
        asc.builds[0]["attributes"]["processingState"] = "VALID"
        self.assertEqual(self.advance()["state"], "submitted-for-review")

    def test_a_build_apple_refused_stops_without_waiting(self):
        for state in ("FAILED", "INVALID"):
            with self.subTest(state=state):
                self.setUp()
                asc = self.connect(processing=state)
                with self.assertRaisesRegex(ValueError, "did not accept build 14"):
                    self.advance()
                self.assertEqual((self.pauses, asc.mutations), ([], []))

    def test_a_build_without_the_export_compliance_answer_stops_before_any_change(self):
        for answer in (None, True):
            with self.subTest(answer=answer):
                self.setUp()
                asc = self.connect(encryption=answer)
                with self.assertRaisesRegex(ValueError, "did not answer export compliance.*never patches"):
                    self.advance()
                self.assertEqual(asc.mutations, [])
                self.assertNotIn("app-store-submitted.json", [name for _, name in self.ledger.files])


class NoticeTests(Case):
    def submitted(self, **version):
        asc = self.connect(versions=[dict(build="b1", **version)])
        self.ledger.put("0.1.13-14", store.SUBMITTED, b"{}")
        return asc

    def test_the_notice_waits_while_apple_reviews_and_is_sent_once_when_the_build_is_live(self):
        asc = self.submitted(state="IN_REVIEW")
        self.assertEqual(store.pending_notice(self.ledger), RECEIPT)
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(store.publish_notice(self.ledger, RECEIPT)["notice"], "awaiting-app-store-release")
        self.assertEqual(self.announced, [])
        asc.versions["v1"]["state"] = "READY_FOR_DISTRIBUTION"
        result = store.publish_notice(self.ledger, RECEIPT)
        self.assertEqual((result["state"], result["notice"]), ("released", "published"))
        self.assertEqual(self.announced, [("ios", "0.1.13", "14")])
        self.assertIsNone(store.pending_notice(self.ledger))
        again = store.publish_notice(self.ledger, RECEIPT)
        self.assertEqual((again["state"], again["notice"]), ("released", "already-published"))
        self.assertEqual(len(self.announced), 1)
        self.assertEqual(asc.mutations, [])

    def test_a_notice_an_admin_withdrew_is_final_too(self):
        self.submitted(state="READY_FOR_SALE", old_key=True)
        self.announce = lambda app, receipt: "withdrawn-by-admin"
        with patch.object(store, "announce", side_effect=self.announce):
            self.assertEqual(store.publish_notice(self.ledger, RECEIPT)["notice"], "withdrawn-by-admin")
        self.assertIsNone(store.pending_notice(self.ledger))

    def test_nothing_is_pending_without_a_submission_or_after_the_notice(self):
        self.assertIsNone(store.pending_notice(Ledger(receipt=None)))
        self.assertIsNone(store.pending_notice(self.ledger))
        self.ledger.put("0.1.13-14", store.SUBMITTED, b"{}")
        self.assertEqual(store.pending_notice(self.ledger), RECEIPT)
        self.ledger.put("0.1.13-14", store.RELEASED, b"{}")
        self.assertIsNone(store.pending_notice(self.ledger))

    def test_states_that_need_the_developer_turn_the_run_red_with_apples_state(self):
        for state in ("REJECTED", "METADATA_REJECTED", "DEVELOPER_REJECTED", "INVALID_BINARY", "PENDING_DEVELOPER_RELEASE",
                      "PREPARE_FOR_SUBMISSION", "DEVELOPER_REMOVED_FROM_SALE"):
            with self.subTest(state=state):
                self.setUp()
                self.submitted(state=state)
                with self.assertRaisesRegex(ValueError, state):
                    store.publish_notice(self.ledger, RECEIPT)
                self.assertEqual(self.announced, [])
                self.assertNotIn(store.RELEASED, [name for _, name in self.ledger.files])

    def test_a_vanished_version_or_another_build_is_an_error_not_a_wait(self):
        self.connect()
        with self.assertRaisesRegex(ValueError, "has no iOS version 0.1.13"):
            store.publish_notice(self.ledger, RECEIPT)
        self.setUp()
        self.connect(versions=[dict(state="READY_FOR_DISTRIBUTION", build=None)])
        with self.assertRaisesRegex(ValueError, "carries build None, not the sealed build 14"):
            store.publish_notice(self.ledger, RECEIPT)

    def test_an_unreadable_app_store_is_an_error_not_an_answer(self):
        self.submitted(state="IN_REVIEW")
        with patch.object(store, "app_store_versions", side_effect=publish.StoreApiError(403)):
            with self.assertRaises(publish.StoreApiError):
                store.publish_notice(self.ledger, RECEIPT)
        self.assertEqual(self.announced, [])


class ErrorCodeTests(unittest.TestCase):
    def reason(self, body):
        import urllib.error
        return publish.safe_error_reason(urllib.error.HTTPError("https://x.test", 409, "Conflict", {}, io.BytesIO(body)))

    def test_only_an_enum_shaped_app_store_connect_code_leaves_the_adapter(self):
        self.assertEqual(self.reason(json.dumps({"errors": [{"code": "STATE_ERROR", "detail": "secret detail"}]}).encode()), "STATE_ERROR")
        self.assertEqual(self.reason(json.dumps({"errors": [{"code": "ENTITY_ERROR.ATTRIBUTE.INVALID"}]}).encode()),
                         "ENTITY_ERROR.ATTRIBUTE.INVALID")
        for code in ("state error with a message", "lowercase", "A" * 200, None, 7):
            with self.subTest(code=code):
                self.assertEqual(self.reason(json.dumps({"errors": [{"code": code}]}).encode()), "UNSPECIFIED")
        self.assertEqual(self.reason(b"not json"), "UNSPECIFIED")


if __name__ == "__main__":
    unittest.main()
