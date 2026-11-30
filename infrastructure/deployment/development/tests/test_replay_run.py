from collections import Counter
from datetime import date, datetime, time as clock, timedelta
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'lib'))
from replay import plan, run
from replay.client import ApiError


YESTERDAY = date.today() - timedelta(days=1)   # every slot of the plan lies in the past


class ReplayRunTests(unittest.TestCase):
    def setUp(self):
        self.state = tempfile.TemporaryDirectory()
        self.offsets = []
        self.replay = run.Replay(plan.build(YESTERDAY, 2), 'http://127.0.0.1:9', 'http://127.0.0.1:9',
                                 self.offsets.append, self.state.name, log=lambda _: None)
        signed_out = ApiError('GET', '/api/authentication/me', 401, {'code': 'AUTH_REQUIRED'})
        self.replay.http.call = mock.Mock(side_effect=signed_out)

    def tearDown(self):
        self.state.cleanup()

    def test_current_business_date_resets_previous_day_closed_drawer_state(self):
        self.replay.cash_open = False
        self.replay.travel = mock.Mock(side_effect=run.EndOfDay())
        self.replay.final = mock.Mock()
        self.replay.business_date()
        self.assertIsNone(self.replay.cash_open)
        self.replay.final.assert_called_once()

    def test_cash_off_never_opens_or_closes_a_drawer(self):
        desk = mock.Mock()
        desk.get.return_value = {'mode': 'OFF', 'shift': None}
        self.replay.close_previous_business_days = mock.Mock()
        self.replay.open_cash(YESTERDAY, desk)
        self.assertFalse(self.replay.cash_open)
        self.assertIsNone(self.replay.close_cash(YESTERDAY, desk))
        desk.post.assert_not_called()
        self.replay.close_previous_business_days.assert_called_once_with(YESTERDAY)

    def test_cash_off_reuses_and_closes_shift_opened_before_policy_change(self):
        desk = mock.Mock()
        desk.get.return_value = {'mode': 'OFF', 'shift': {'id': 'existing', 'expectedCash': 2000000}}
        self.replay.close_previous_business_days = mock.Mock()
        self.replay.open_cash(YESTERDAY, desk)
        self.assertTrue(self.replay.cash_open)
        desk.post.assert_not_called()
        self.replay.close_cash(YESTERDAY, desk)
        self.assertEqual(desk.post.call_args.args[0], f'{run.FINANCE}/cash-shifts/existing/close')
        self.assertEqual(desk.post.call_args.args[1]['closeMethod'], 'MANUAL')

    def test_cash_enabled_opens_once_and_reuses_current_shift(self):
        for mode in ('DAILY', 'HANDOVER'):
            desk = mock.Mock()
            desk.get.return_value = {'mode': mode, 'shift': None}
            self.replay.close_previous_business_days = mock.Mock()
            self.replay.open_cash(YESTERDAY, desk)
            self.assertTrue(self.replay.cash_open)
            desk.post.assert_called_once()
            desk.post.reset_mock()
            desk.get.return_value = {'mode': mode, 'shift': {'id': 'existing'}}
            self.replay.open_cash(YESTERDAY, desk)
            desk.post.assert_not_called()

    def test_unknown_cash_mode_and_missing_enabled_shift_stop_replay(self):
        desk = mock.Mock()
        self.replay.close_previous_business_days = mock.Mock()
        desk.get.return_value = {'mode': 'OTHER', 'shift': None}
        with self.assertRaisesRegex(RuntimeError, 'Unknown cash'):
            self.replay.open_cash(YESTERDAY, desk)
        desk.get.return_value = {'mode': 'DAILY', 'shift': None}
        with self.assertRaisesRegex(RuntimeError, 'active replay cash shift'):
            self.replay.close_cash(YESTERDAY, desk)
        desk.post.assert_not_called()

    def test_old_business_day_closes_only_after_checklist_is_clear(self):
        actor = mock.Mock()
        previous = YESTERDAY - timedelta(days=1)
        actor.get.side_effect = [
            {'businessDate': previous.isoformat(), 'latestClosableDate': previous.isoformat(), 'native': True, 'issues': []},
            {'businessDate': YESTERDAY.isoformat()},
            {'businessDate': YESTERDAY.isoformat()},
        ]
        self.replay.actor = mock.Mock(return_value=actor)
        self.replay.close_previous_business_days(YESTERDAY)
        self.assertEqual(actor.post.call_args.args[0], f'{run.FINANCE}/business-days/{previous}/close')
        actor.post.reset_mock()
        actor.get.side_effect = None
        actor.get.return_value = {'businessDate': previous.isoformat(), 'latestClosableDate': previous.isoformat(),
                                 'native': True, 'issues': [{'kind': 'OPEN_CASH_SHIFT'}]}
        with self.assertRaisesRegex(RuntimeError, 'resolve its checklist'):
            self.replay.close_previous_business_days(YESTERDAY)
        actor.post.assert_not_called()

    def test_out_of_order_uses_reasoned_versioned_operational_action(self):
        actor = mock.Mock()
        actor.get.return_value = {'updatedAt': '2026-10-01T00:00:00Z'}
        actor.post.return_value = {'id': 'repair'}
        self.replay.actor = mock.Mock(return_value=actor)
        self.replay.queue = mock.Mock()
        self.replay.out_of_order('desk1', 'housekeeper1')
        path, payload = actor.post.call_args_list[0].args
        self.assertTrue(path.endswith('/operational-status'))
        self.assertEqual(payload['statusId'], 'dev-room-status-a-maintenance')
        self.assertEqual(payload['expectedUpdatedAt'], '2026-10-01T00:00:00Z')
        self.assertTrue(payload['reason'])
        actor.call.assert_not_called()
        self.assertEqual(self.replay.repair_task, 'repair')

    def test_booking_rooms_follow_the_plan_lines_not_the_response_order(self):
        booking = next(b for b in self.replay.plan.bookings if len(b.lines) > 1)
        created = {'id': 'booking-1', 'rooms': [{'id': f'reservation-{line.room.code}', 'roomId': line.room.id}
                                                for line in reversed(booking.lines)]}
        self.replay.remember(booking, created)
        self.assertEqual(self.replay.booked[booking.key]['rooms'],
                         [f'reservation-{line.room.code}' for line in booking.lines])

    def test_every_booking_create_sends_its_own_idempotency_key(self):
        booking = self.replay.plan.bookings[0]
        desk = mock.Mock()
        desk.post.side_effect = lambda path, body=None, **_: {
            'id': f'booking-{desk.post.call_count}', 'code': f'BK-{desk.post.call_count}', 'folio': {'total': 1_000_000},
            'rooms': [{'id': f'reservation-{room["roomId"]}', 'roomId': room['roomId']} for room in (body or {}).get('rooms', [])]}
        self.replay.first_night = mock.Mock(return_value=500_000)
        self.replay.create_bookings(*booking.created, desk)
        keys = [call.kwargs['headers']['Idempotency-Key'] for call in desk.post.call_args_list
                if call.args[0].endswith('/bookings')]
        self.assertTrue(keys)
        self.assertTrue(all(keys))
        self.assertEqual(len(set(keys)), len(keys))

    def test_a_failed_slot_puts_the_backend_back_on_wall_time(self):
        with mock.patch.object(run.Replay, 'slot_s0', side_effect=RuntimeError('refused')):
            with self.assertRaisesRegex(RuntimeError, 'refused'):
                self.replay.run()
        self.assertTrue(self.offsets[0].startswith('-PT'))
        self.assertIsNone(self.offsets[-1])
        self.assertEqual(self.replay.offset.total_seconds(), 0)

    def test_a_drawer_is_counted_to_the_dong(self):
        # Hundreds left by 8% VAT are counted in 500 and 200 đ notes, so the count matches the book exactly.
        for amount in (2_000_000, 3_457_000, 1_234_000, 999_000, 3_457_500, 2_011_100, 1_100, 600):
            counted, rest = run.count_drawer(amount, 0.5)
            self.assertEqual((rest, sum(int(k) * v for k, v in counted.items())), (0, amount))
            self.assertTrue(set(counted) <= {str(d) for d in run.DENOMINATIONS})
        # Without the small notes, the change no note can make is reported instead of being miscounted.
        self.assertEqual(run.count_drawer(3_457_500, 0.5, run.DENOMINATIONS[:-2])[1], 500)

    def test_every_task_closes_with_a_photo_of_its_subject(self):
        keys = {request[2] for request in plan.GUEST_REQUESTS + plan.GUEST_REQUESTS_EN}
        keys |= {task[3] for task in plan.INTERNAL_TASKS} | {'clean', 'inspect', 'water', 'minibar', 'aircon-outdoor'}
        self.assertEqual(keys - set(run.EVIDENCE), set())
        sources = (run.ASSETS / 'SOURCES.md').read_text()
        for name in {name for names in run.EVIDENCE.values() for name in names}:
            self.assertTrue((run.ASSETS / name).is_file(), name)
            self.assertIn(f'| {name} |', sources)

    def test_tasks_are_claimed_first_and_close_by_their_length(self):
        calls, offsets = [], []

        class Staff:
            def __init__(self, name):
                self.name, self.id = name, 'staff-' + name

            def post(self, path, body=None, **_):
                calls.append((self.name, path.rsplit('/', 1)[-1]))

            def call(self, method, path, body=None, **_):
                calls.append((self.name, path.rsplit('/', 1)[-1]))

            def upload(self, path, *_):
                calls.append((self.name, 'evidence'))

            def get(self, path, **_):
                return {'status': 'ESCALATED_TO_RECEPTION'}

        self.replay.actor = lambda name, hours=8: Staff(name)
        self.replay.travel = lambda target: (offsets.append(target), calls.append(('clock', target)))
        with mock.patch.object(run.time, 'sleep'):
            self.replay.queue('quick', 'housekeeper3', 'water', 'done', False)
            self.replay.queue('long', 'housekeeper3', 'clean', 'done', True)
            self.replay.queue('late', 'housekeeper3', 'towels', 'done', False, assigner='desk2')
            self.replay.queue('back', 'housekeeper3', 'tea', 'done', False, handback='housekeeper1')
            self.replay.work()
        first, second = [i for i, c in enumerate(calls) if c[0] == 'clock']
        # Everything but the escalated request is claimed before the clock moves; the handed-back one is claimed twice.
        self.assertEqual(sorted(calls[:first]), [('housekeeper1', 'claim'), ('housekeeper1', 'release')]
                         + [('housekeeper3', 'claim')] * 3)
        self.assertLess(calls.index(('housekeeper1', 'release')), first)
        self.assertEqual(calls[first + 1], ('desk2', 'assign'))
        self.assertEqual([c[1] for c in calls[first + 2:second]], ['evidence', 'complete'] * 2)
        self.assertEqual([c[1] for c in calls[second + 1:]], ['evidence', 'complete'] * 2)
        self.assertGreaterEqual((offsets[1] - offsets[0]).total_seconds(), 15 * 60)
        self.assertEqual((self.replay.waiting, self.replay.held), ([], []))

    def test_two_housekeepers_work_the_morning_and_one_the_evening_sharing_the_rooms(self):
        crew = self.replay.roster(self.replay.plan.today)
        self.assertEqual((crew['housekeepers'], crew['night_housekeeper']), (['housekeeper1', 'housekeeper2'], 'housekeeper3'))
        day = self.replay.plan.today
        for hour, expected in ((8, ['housekeeper1', 'housekeeper2']), (15, run.HOUSEKEEPERS), (21, ['housekeeper3'])):
            with mock.patch.object(self.replay, 'now', return_value=datetime.combine(day, clock(hour), plan.ZONE)):
                self.assertEqual(self.replay.on_duty(crew), list(expected))
        given = Counter(self.replay.next_housekeeper(crew['housekeepers']) for _ in range(7))
        self.assertEqual(sorted(given.values()), [3, 4])

    def test_rooms_are_taken_at_once_and_cleaned_one_after_another(self):
        calls = []

        class Staff:
            def __init__(self, name):
                self.name, self.id = name, 'staff-' + name

            def post(self, path, body=None, **_):
                calls.append((self.name, path.rsplit('/', 2)[-2], path.rsplit('/', 1)[-1]))

            def call(self, method, path, body=None, **_):
                calls.append((self.name, path.rsplit('/', 2)[-2], path.rsplit('/', 1)[-1]))

            def upload(self, path, *_):
                pass

        self.replay.actor = lambda name, hours=8: Staff(name)
        self.replay.travel = lambda target: calls.append(('clock',))
        self.replay.post = lambda *_: None
        with mock.patch.object(run.time, 'sleep'), mock.patch.object(run.time, 'monotonic', return_value=0):
            self.replay.clean([(f'task-{n}', f'20{n}') for n in range(5)], ['housekeeper1', 'housekeeper2'])
        # An offer escalates to the desk after ten minutes, so every room is claimed before the clock moves.
        first = calls.index(('clock',))
        self.assertEqual(sorted(c[2] for c in calls[:first]), ['claim'] * 5)
        # Then each round closes one room per housekeeper.
        rounds = ' '.join('|' if c == ('clock',) else c[2] for c in calls[first + 1:]).split('|')
        self.assertEqual([r.split() for r in rounds], [['complete'] * 2, ['complete'] * 2, ['complete']])

    def test_the_desk_says_none_instead_of_zero(self):
        self.assertEqual(run.room_counts(0, 13), ('không có phòng trả', '13 phòng khách đến'))
        self.assertEqual(run.room_counts(7, 0), ('7 phòng trả', 'không có khách đến'))

    def test_the_business_date_stops_at_the_end_time(self):
        end = datetime.now(plan.ZONE) - timedelta(hours=1)
        self.replay.until = lambda: end
        with self.assertRaises(run.EndOfDay):
            self.replay.travel(end + timedelta(minutes=1))
        self.assertEqual(self.offsets, [])

    def test_e_invoices_are_issued_in_code_order_up_to_the_day_s_own_checkouts(self):
        day = self.replay.plan.today
        left = {'b1': day - timedelta(days=2), 'b2': day - timedelta(days=1), 'b3': day, 'b4': day - timedelta(days=1)}
        for key, departure in left.items():
            booking = mock.Mock(key=key, departure=departure, company=None, settle='CASH')
            self.replay.plan.bookings.append(booking)
            self.replay.booked[key] = {'id': 'id-' + key}
        drafts = [{'id': f'inv-{key}', 'code': f'EIV26-{n:04d}', 'bookingId': 'id-' + key, 'serial': '1C26TSH',
                   'buyerName': 'Khách'} for n, key in ((3, 'b2'), (1, 'b1'), (4, 'b3'), (5, 'b4'))]
        accountant = mock.Mock()
        accountant.get.side_effect = lambda path, **_: {'items': drafts if path == run.EINVOICE else []}
        self.replay.accounting(day, accountant)
        issued = [(c.args[0].split('/')[-2], c.args[1]['invoiceNo']) for c in accountant.post.call_args_list
                  if c.args[0].endswith('/manual-issued')]
        # Today's checkout keeps its draft, and so does every later code, so numbers never run against the codes.
        self.assertEqual(issued, [('inv-b1', '00000001'), ('inv-b2', '00000002')])

    def test_the_replay_signs_in_with_the_seeded_accounts(self):
        source = (Path(run.__file__).parent / 'run.py').read_text()
        self.assertNotIn('example.test', source)
        seed = next((Path(__file__).resolve().parents[4] / 'backend/src/main/resources/db/seeds').glob('V*.sql')).read_text()
        for email in list(run.LOGINS.values()) + list(run.ANNHIEN_LOGINS.values()):
            self.assertIn(f"'{email}'", seed)

    def test_open_channels_reuses_the_hotel_s_default_channels(self):
        manager = mock.Mock()
        manager.get.return_value = {'items': [{'id': 'ch-desk', 'name': 'Lễ tân', 'taskId': None},
                                              {'id': 'ch-task', 'name': 'Buồng phòng', 'taskId': 'task-1'},
                                              {'id': 'ch-hotel', 'name': 'Toàn khách sạn', 'taskId': None}]}
        manager.post.return_value = {'id': 'ch-housekeeping'}
        self.replay.actors['manager'] = manager
        self.replay.joined.add(('manager', 'Lễ tân'))
        self.replay.open_channels()
        # Only the missing default is opened; a task's own chat never stands in for a hotel channel.
        opened = [c.args[1]['name'] for c in manager.post.call_args_list if c.args[0] == run.CHANNELS]
        self.assertEqual(opened, ['Buồng phòng'])
        self.assertEqual(self.replay.channels,
                         {'Lễ tân': 'ch-desk', 'Buồng phòng': 'ch-housekeeping', 'Toàn khách sạn': 'ch-hotel'})

    def test_the_second_hotel_gets_stays_tasks_and_chat_of_its_own(self):
        team = {}

        def sign_in(http, mail, email, kind='STAFF', hours=8, hotel=run.HOTEL):
            actor = mock.Mock(hotel=hotel)
            actor.sign_in.return_value = actor
            actor.post.side_effect = lambda path, body=None, **_: (
                {'guestCredential': {'accessToken': 'guest-' + body['roomId']}} if path.endswith('/reservations')
                else {'id': 'task-1'})
            actor.get.return_value = {'items': [{'id': 'ch-' + name, 'name': name, 'taskId': None}
                                                for name in plan.ANNHIEN_MEMBERS]}
            team[email] = actor
            return actor

        guest = []
        self.replay.http.call = mock.Mock(side_effect=lambda method, path, body=None, **options: (
            guest.append((path, options['token'])) or ({} if path.endswith('guest-service-requests') else {'id': 'request-1'})))
        with mock.patch.object(run, 'Actor', side_effect=sign_in):
            self.replay.annhien()
        self.assertEqual({actor.hotel for actor in team.values()}, {'dev-hotel-b'})
        roles = {role: team[email] for role, email in run.ANNHIEN_LOGINS.items()}
        stays = [c.args[1] for c in roles['desk'].post.call_args_list if c.args[0].endswith('/reservations')]
        self.assertEqual([s['roomId'] for s in stays],
                         [run.annhien_room(code) for code, _ in plan.ANNHIEN_STAYS] + ['dev-room-b-107'])
        self.assertTrue(all(c.args[0].startswith('/api/booking/accommodations/dev-hotel-b/')
                            for c in roles['desk'].post.call_args_list if c.args[0].endswith('/reservations')))
        # Only tomorrow's arrival is registered ahead; the in-house rooms start now.
        self.assertEqual(['startsAt' in s for s in stays], [False] * len(plan.ANNHIEN_STAYS) + [True])
        # The guest of room 201 asks from their own QR, and the housekeeper takes that request.
        self.assertEqual({token for _, token in guest}, {'guest-dev-room-b-201'})
        roles['housekeeper'].post.assert_any_call('/api/task/accommodations/dev-hotel-b/tasks/request-1/claim')
        repair = [c.args[1] for c in roles['desk'].post.call_args_list if c.args[0].endswith('/tasks')]
        self.assertEqual(repair, [{'category': 'maintenance', 'content': plan.ANNHIEN_TASK[1], 'roomId': 'dev-room-b-105'}])
        said = [(c.args[0].split('/')[-2], c.args[1]['body']) for actor in roles.values()
                for c in actor.post.call_args_list if c.args[0].endswith('/messages')]
        self.assertEqual(sorted(said), sorted(('ch-' + channel, text) for channel, _, text in plan.ANNHIEN_MESSAGES))


    def test_identity_retention_is_written_directly_without_a_challenge(self):
        # Regression (T29): 0.1.11 removed every action-OTP challenge route; the replay must not call them.
        owner = mock.Mock()
        self.replay.retention(owner)
        base = f'/api/configuration/accommodations/{run.HOTEL}/business-policies'
        value = {'purgeAfterCheckoutHours': 336, 'unusedDeclarationDays': 7}
        owner.post.assert_called_once_with(base, {'key': 'guest.identity_retention', 'value': value})
        owner.call.assert_not_called()

        owner = mock.Mock()
        owner.post.side_effect = ApiError('POST', base, 409, {'code': 'CONFIGURATION_ALREADY_EXISTS'})
        self.replay.retention(owner)
        owner.call.assert_called_once_with('PUT', f'{base}/guest.identity_retention', {'value': value})

        owner = mock.Mock()
        owner.post.side_effect = ApiError('POST', base, 403, {'code': 'FORBIDDEN'})
        with self.assertRaises(ApiError):
            self.replay.retention(owner)
        owner.call.assert_not_called()

    def test_no_replay_request_uses_a_removed_challenge_route(self):
        lib = Path(run.__file__).resolve().parent
        for source in sorted(lib.glob('*.py')):
            with self.subTest(source=source.name):
                self.assertNotIn('/challenge', source.read_text())


if __name__ == '__main__':
    unittest.main()
