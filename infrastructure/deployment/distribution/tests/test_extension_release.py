import json
import hashlib
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import extension_release as chrome
from core import encode


ITEM = "a" * 32
NAME = "publishers/publisher/items/" + ITEM


def revision(state, version="0.1.10"):
    return {"state": state, "distributionChannels": [{"crxVersion": version, "deployPercentage": 100}]}


def status(published=None, submitted=None, **extra):
    result = {"name": NAME, "itemId": ITEM, **extra}
    if published:
        result["publishedItemRevisionStatus"] = published
    if submitted:
        result["submittedItemRevisionStatus"] = submitted
    return result


class LifecycleTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"CWS_PUBLISHER_ID": "publisher", "CWS_EXTENSION_ID": ITEM,
                                         "CWS_SERVICE_ACCOUNT_JSON": "{}"}, clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.token = patch.object(chrome, "google_token", return_value="test")
        self.token.start()
        self.addCleanup(self.token.stop)
        self.manifest = {"app": "extension", "key": "0.1.10-0.1.10", "version": "0.1.10",
                         "source": "b" * 40, "files": {"extension.zip": "digest"}}
        self.receipt = {**self.manifest, "state": "uploaded-draft", "chrome_item": NAME}
        self.data = {"manifest.json": encode(self.manifest)}
        self.ledger = Mock()
        self.ledger.read.side_effect = lambda key, name: self.data.get(name)
        def put(key, name, value):
            if name in self.data and self.data[name] != value:
                raise ValueError("Immutable artifact collision")
            self.data[name] = value
        self.ledger.put.side_effect = put

    def test_submit_default_review_then_confirm_exact_version(self):
        requests = []
        def http(url, token, data=None):
            requests.append((url, data))
            if url.endswith(":publish"):
                self.assertIn("publish-attempt.json", self.data)
                self.assertEqual(json.loads(data), {"publishType": "DEFAULT_PUBLISH",
                                                   "skipReview": False, "blockOnWarnings": True})
                return {"name": NAME, "itemId": ITEM, "state": "PENDING_REVIEW"}
            return status(submitted=revision("PENDING_REVIEW")) if len(requests) > 1 else status()
        with patch.object(chrome, "http", side_effect=http):
            result = chrome.advance(self.ledger, self.receipt)
        self.assertEqual(result["state"], "pending-review")
        self.assertNotIn("published.json", self.data)

    def test_lost_publish_response_reconciles_without_second_post(self):
        sent = []
        def http(url, token, data=None):
            if data:
                sent.append(data)
                raise TimeoutError()
            return status(submitted=revision("PENDING_REVIEW")) if sent else status()
        with patch.object(chrome, "http", side_effect=http):
            with self.assertRaises(TimeoutError):
                chrome.advance(self.ledger, self.receipt)
            self.assertEqual(chrome.advance(self.ledger, self.receipt)["state"], "pending-review")
        self.assertEqual(len(sent), 1)

    def test_unconfirmed_lost_response_never_reposts(self):
        calls = []
        def http(url, token, data=None):
            if data:
                calls.append(url)
                raise TimeoutError()
            return status()
        with patch.object(chrome, "http", side_effect=http):
            with self.assertRaises(TimeoutError):
                chrome.advance(self.ledger, self.receipt)
            with self.assertRaisesRegex(ValueError, "uncertain"):
                chrome.advance(self.ledger, self.receipt)
        self.assertEqual(len(calls), 1)

    def test_marker_storage_failure_prevents_publish(self):
        self.ledger.put.side_effect = ValueError("Artifact readback mismatch")
        with patch.object(chrome, "http", return_value=status()) as http:
            with self.assertRaisesRegex(ValueError, "readback"):
                chrome.advance(self.ledger, self.receipt)
        self.assertEqual(http.call_count, 1)

    def test_explicit_retry_ack_only_resubmits_when_store_has_no_submission(self):
        with patch.object(chrome, "http", side_effect=[status(), TimeoutError()]):
            with self.assertRaises(TimeoutError):
                chrome.advance(self.ledger, self.receipt)
        os.environ["DISTRIBUTION_PUBLISH_RETRY_ACK"] = hashlib.sha256(self.data["publish-attempt.json"]).hexdigest()
        with patch.object(chrome, "http", side_effect=[
                status(), {"name": NAME, "itemId": ITEM, "state": "PENDING_REVIEW"},
                status(submitted=revision("PENDING_REVIEW"))]) as http:
            self.assertEqual(chrome.advance(self.ledger, self.receipt)["state"], "pending-review")
            self.assertEqual(sum(len(c.args) == 3 for c in http.call_args_list), 1)
        with patch.object(chrome, "http", return_value=status(submitted=revision("PENDING_REVIEW"))) as http:
            chrome.advance(self.ledger, self.receipt)
            self.assertEqual(http.call_count, 1)

    def test_legacy_receipt_without_store_identity_is_not_auto_published(self):
        del self.receipt["chrome_item"]
        with patch.object(chrome, "http") as http:
            with self.assertRaisesRegex(ValueError, "legacy"):
                chrome.advance(self.ledger, self.receipt)
            http.assert_not_called()

    def test_resume_confirms_only_matching_published_version_without_resubmitting(self):
        with patch.object(chrome, "http", return_value=status(published=revision("PUBLISHED"))) as http:
            self.assertEqual(chrome.advance(self.ledger, self.receipt)["state"], "published")
            self.assertEqual(chrome.advance(self.ledger, self.receipt)["state"], "published")
        self.assertTrue(all(len(c.args) == 2 for c in http.call_args_list))
        self.assertEqual(json.loads(self.data["published.json"])["version"], "0.1.10")

    def test_old_published_version_does_not_mask_pending_review(self):
        with patch.object(chrome, "http", return_value=status(
                published=revision("PUBLISHED", "0.1.9"), submitted=revision("PENDING_REVIEW"))):
            self.assertEqual(chrome.advance(self.ledger, self.receipt)["state"], "pending-review")
        self.assertNotIn("published.json", self.data)

    def test_testers_is_not_reported_as_public(self):
        with patch.object(chrome, "http", return_value=status(published=revision("PUBLISHED_TO_TESTERS"))):
            self.assertEqual(chrome.advance(self.ledger, self.receipt)["state"], "published-to-testers")
        self.assertNotIn("published.json", self.data)

    def test_rejected_cancelled_staged_and_unknown_require_attention(self):
        for state in ["REJECTED", "CANCELLED", "STAGED", "ITEM_STATE_UNSPECIFIED"]:
            with self.subTest(state=state), patch.object(chrome, "http", return_value=status(
                    submitted=revision(state))) as http, self.assertRaises(ValueError):
                chrome.advance(self.ledger, self.receipt)
            self.assertEqual(http.call_count, 1)

    def test_policy_flags_and_wrong_identity_block_submission(self):
        for payload in [status(warned=True), status(takenDown=True), {"name": "other", "itemId": ITEM}]:
            with self.subTest(payload=payload), patch.object(chrome, "http", return_value=payload) as http:
                with self.assertRaises(ValueError):
                    chrome.advance(self.ledger, self.receipt)
                self.assertEqual(http.call_count, 1)

    def test_other_or_unidentified_submission_is_never_replaced(self):
        for rev in [revision("PENDING_REVIEW", "0.1.11"), {"state": "PENDING_REVIEW"}]:
            with patch.object(chrome, "http", return_value=status(submitted=rev)) as http:
                with self.assertRaisesRegex(ValueError, "another or unidentified"):
                    chrome.advance(self.ledger, self.receipt)
                self.assertEqual(http.call_count, 1)

    def test_changed_target_or_manifest_never_mutates(self):
        self.data["publish-attempt.json"] = encode({"name": "other"})
        with patch.object(chrome, "http") as http:
            with self.assertRaisesRegex(ValueError, "identity mismatch"):
                chrome.advance(self.ledger, self.receipt)
            http.assert_not_called()
        self.data["manifest.json"] = b"changed"
        with patch.object(chrome, "http") as http:
            with self.assertRaisesRegex(ValueError, "immutable manifest"):
                chrome.advance(self.ledger, self.receipt)
            http.assert_not_called()

    def test_post_success_without_version_confirmation_is_not_published(self):
        with patch.object(chrome, "http", side_effect=[
                status(), {"name": NAME, "itemId": ITEM, "state": "PUBLISHED"}, status()]):
            self.assertEqual(chrome.advance(self.ledger, self.receipt)["state"], "submission-awaiting-confirmation")
        self.assertNotIn("published.json", self.data)

    def test_new_upload_blocked_by_pending_review_or_same_or_newer_version(self):
        for payload in [status(submitted=revision("PENDING_REVIEW", "0.1.9")),
                        status(published=revision("PUBLISHED")),
                        status(published=revision("PUBLISHED", "0.1.11"))]:
            with patch.object(chrome, "http", return_value=payload), self.assertRaises(ValueError):
                chrome.before_upload("0.1.10")

    def test_new_upload_allows_older_published_version(self):
        with patch.object(chrome, "http", return_value=status(published=revision("PUBLISHED", "0.1.9"))):
            chrome.before_upload("0.1.10")

    def test_new_version_can_replace_older_rejected_revision_but_never_pending(self):
        old = status(submitted=revision("REJECTED", "0.1.9"))
        with patch.object(chrome, "http", return_value=old):
            chrome.before_upload("0.1.10")
        self.assertIsNone(chrome.observed(old, "0.1.10"))
        with patch.object(chrome, "http", return_value=status(submitted=revision("REJECTED"))):
            with self.assertRaises(ValueError):
                chrome.before_upload("0.1.10")


if __name__ == "__main__":
    unittest.main()
