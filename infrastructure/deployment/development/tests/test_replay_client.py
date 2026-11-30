"""Replay authentication follows the same independent login/duty contract as the apps."""
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'lib'))
from replay.client import Actor


class ReplayClientTests(unittest.TestCase):
    def actor(self, kind='STAFF', shift=None):
        http, mail = Mock(), Mock()
        http.call.side_effect = [
            {'challengeId': 'challenge'},
            {'status': 'AUTHENTICATED', 'accessToken': 'test-access', 'refreshToken': 'test-refresh'},
            {'shift': shift},
            {'shift': {'id': 'new-shift'}},
        ]
        return Actor(http, mail, 'staff@example.test', kind=kind, hours=4), http

    def test_staff_starts_duty_after_receiving_login_tokens(self):
        actor, http = self.actor()
        actor.sign_in()
        self.assertEqual(actor.access, 'test-access')
        self.assertEqual(http.call.call_count, 4)
        read, start = http.call.call_args_list[-2:]
        self.assertEqual(read.args[:2], ('GET', '/api/staff/accommodations/dev-hotel-a/work-shifts/current'))
        self.assertEqual(read.kwargs['token'], 'test-access')
        self.assertEqual(start.args, ('POST', read.args[1] + '/start', {'durationHours': 4}))
        self.assertEqual(start.kwargs['token'], 'test-access')

    def test_existing_duty_is_kept_without_starting_another(self):
        actor, http = self.actor(shift={'id': 'active-shift'})
        actor.sign_in()
        self.assertEqual(http.call.call_count, 3)

    def test_non_staff_does_not_call_staff_duty_api(self):
        for kind in ['OWNER', 'AGENCY', 'ADMIN']:
            with self.subTest(kind=kind):
                actor, http = self.actor(kind=kind)
                actor.sign_in()
                self.assertEqual(http.call.call_count, 2)


if __name__ == '__main__':
    unittest.main()
