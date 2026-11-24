from collections import Counter
from datetime import date, timedelta
from pathlib import Path
import re
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'lib'))
from replay import plan
from replay.people import valid_cccd, valid_passport


TODAY = date(2026, 10, 4)


def age(born, on):
    return on.year - born.year - ((on.month, on.day) < (born.month, born.day))


class PlanTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.plan = plan.build(TODAY)
        cls.stays = [b for b in cls.plan.bookings if b.outcome == 'stay']

    def nights(self, bookings):
        sold = Counter()
        for booking in bookings:
            for offset in range(booking.nights):
                sold[booking.arrival + timedelta(days=offset)] += len(booking.lines)
        return sold

    def test_no_room_is_promised_twice_on_one_night(self):
        held = Counter()
        for booking in self.plan.bookings:
            for line in booking.lines:
                for offset in range(booking.nights):
                    held[(line.room.code, booking.arrival + timedelta(days=offset))] += 1
        self.assertEqual([key for key, count in held.items() if count > 1], [])

    def test_out_of_order_room_is_empty_from_its_start(self):
        for booking in self.plan.bookings:
            if any(line.room.code == plan.OUT_OF_ORDER for line in booking.lines):
                self.assertLessEqual(booking.departure, self.plan.out_of_order, booking.key)

    def test_occupancy_stays_in_a_believable_band(self):
        sold = self.nights(self.stays)
        for night in self.plan.days[2:]:
            share = sold[night] / 30
            self.assertTrue(0.5 <= share <= 0.82, (night, share))
        tonight = sold[TODAY] / 29
        self.assertTrue(0.66 <= tonight <= 0.8, tonight)
        future = [sold[TODAY + timedelta(days=i)] for i in range(1, 8)]
        self.assertEqual(future, sorted(future, reverse=True))

    def test_every_step_happens_in_order(self):
        first = plan.slot_key(*self.plan.slots()[0])
        for booking in self.plan.bookings:
            check_in = plan.slot_key(*booking.check_in)
            if booking.walk_in:
                self.assertIsNone(booking.created)
            else:
                created = plan.slot_key(*booking.created)
                self.assertGreaterEqual(created, first, booking.key)
                self.assertLess(created, check_in, booking.key)
            if booking.cancel:
                self.assertLess(plan.slot_key(*booking.created), plan.slot_key(*booking.cancel), booking.key)
                self.assertLess(booking.cancel[0], booking.arrival, booking.key)
            for extra in booking.extras:
                self.assertGreaterEqual(plan.slot_key(extra.day, extra.slot), check_in, booking.key)
                self.assertLess(extra.day, TODAY)

    def test_parties_fit_their_rooms(self):
        for booking in self.plan.bookings:
            for line in booking.lines:
                adults = [p for p in line.people if p.document_number]
                children = [p for p in line.people if not p.document_number]
                max_adults, max_children = plan.CAPACITY[line.room.kind]
                self.assertTrue(1 <= len(adults) <= max_adults, booking.key)
                self.assertLessEqual(len(children), max_children, booking.key)
                self.assertGreaterEqual(age(line.people[0].date_of_birth, booking.arrival), 18, booking.key)

    def test_adults_carry_a_valid_document_and_children_none(self):
        for booking in self.plan.bookings:
            for line in booking.lines:
                for person in line.people:
                    years = age(person.date_of_birth, booking.arrival)
                    if not person.document_number:
                        self.assertLess(years, 12, person)
                    elif person.nationality == 'VN':
                        self.assertGreaterEqual(years, 14, person)
                        self.assertTrue(valid_cccd(person.document_number, person.date_of_birth, person.gender), person)
                    else:
                        self.assertTrue(valid_passport(person.nationality, person.document_number), person)

    def test_contact_details_pass_the_backend_rules(self):
        email = re.compile(r'^[\w.-]+@([\w-]+\.)+[\w-]{2,4}$')   # GuestProfileRules.EMAIL
        addresses = [p.email for b in self.plan.bookings for l in b.lines for p in l.people if p.email]
        addresses += [c['accounts'] for c in plan.COMPANIES]
        self.assertEqual([a for a in addresses if not email.match(a)], [])
        for booking in self.plan.bookings:
            for person in (p for l in booking.lines for p in l.people):
                self.assertTrue(5 <= len(person.address) <= 300, person)

    def test_nobody_stays_in_two_rooms_at_once(self):
        nights = Counter()
        for booking in self.stays:
            for line in booking.lines:
                for person in line.people:
                    for offset in range(booking.nights):
                        if person.document_number:
                            nights[(person.document_number, booking.arrival + timedelta(days=offset))] += 1
        self.assertEqual([key for key, count in nights.items() if count > 1], [])

    def test_every_guest_of_a_room_is_a_different_person(self):
        # The backend tells a room's guests apart by document, and by name for a child without one.
        for built in (self.plan, plan.build(date(2026, 10, 28), history_days=4)):
            for booking in built.bookings:
                for line in booking.lines:
                    names = [p.full_name for p in line.people]
                    self.assertEqual(len(names), len(set(names)), (booking.key, names))

    def test_the_scripted_scenarios_are_present(self):
        outcomes = Counter(b.outcome for b in self.plan.bookings)
        self.assertEqual(outcomes['no_show'], 1)
        self.assertEqual(outcomes['cancel_fee'], 1)
        self.assertEqual(outcomes['cancel_free'], 3)
        corporate = [b for b in self.plan.bookings if b.settle == 'RECEIVABLE']
        self.assertEqual(len(corporate), 1)
        self.assertTrue(corporate[0].arrival < TODAY < corporate[0].departure)
        self.assertEqual(len(corporate[0].lines), 4)
        self.assertTrue(any(b.walk_in for b in self.plan.bookings))
        self.assertTrue(any(b.arrival == TODAY and b.pwa_group for b in self.plan.bookings))

    def test_sources_and_settlements_stay_inside_the_contract(self):
        for booking in self.plan.bookings:
            self.assertIn(booking.source, plan.SOURCES)
            self.assertIn(booking.settle, ['CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET', 'OTA_COLLECT', 'RECEIVABLE'])
            if booking.settle == 'OTA_COLLECT':
                self.assertIn(booking.source, ['AGODA', 'BOOKING_COM'])
            self.assertIn(booking.purpose, ['business', 'leisure', 'family_event', 'tour_group'])

    def test_departures_leave_in_waves_and_at_most_one_checks_out_late(self):
        late = [b for b in self.stays if b.wave == 2]
        self.assertLessEqual(len(late), 1)
        self.assertEqual({b.wave for b in self.stays} - {2}, {0, 1})
        for booking in late:
            # The approved late check-out leaves on the business date from a room nobody arrives in that day.
            self.assertEqual((booking.departure, len(booking.lines)), (TODAY, 1))
            room = booking.lines[0].room.code
            self.assertFalse([b.key for b in self.stays if b.arrival == TODAY and room in [l.room.code for l in b.lines]])

    def test_about_ten_guest_service_cases_a_day(self):
        # DiFlow scores a process once it has 120 finished cases.
        cases = Counter(e.day for b in self.plan.bookings for e in b.extras if e.kind in ('request', 'order'))
        self.assertGreaterEqual(sum(cases.values()), 130)
        self.assertTrue(all(cases[day] >= 3 for day in self.plan.days[1:]), cases)

    def test_bookings_made_on_the_business_date_come_from_the_morning_desk(self):
        same_day = [b for b in self.plan.bookings if b.created and b.created[0] == TODAY]
        self.assertTrue(same_day)
        self.assertEqual({b.created[1] for b in same_day}, {'S1'})

    def test_same_date_same_plan(self):
        again = plan.build(TODAY)
        self.assertEqual([(b.key, b.booker.full_name, b.arrival, [l.room.code for l in b.lines]) for b in again.bookings],
                         [(b.key, b.booker.full_name, b.arrival, [l.room.code for l in b.lines]) for b in self.plan.bookings])

    def test_other_dates_hold_the_same_invariants(self):
        for offset in (1, 3, 6):
            other = plan.build(TODAY + timedelta(days=offset))
            held = Counter((l.room.code, b.arrival + timedelta(days=i))
                           for b in other.bookings for l in b.lines for i in range(b.nights))
            self.assertEqual(max(held.values()), 1)


if __name__ == '__main__':
    unittest.main()
