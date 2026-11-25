from datetime import date
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'lib'))
from replay import people


TODAY = date(2026, 10, 4)


def age(born):
    return TODAY.year - born.year - ((TODAY.month, TODAY.day) < (born.month, born.day))


class PeopleTests(unittest.TestCase):
    def setUp(self):
        self.people = people.People(seed=7, today=TODAY)

    def test_vietnamese_identity_digits_match_birth_and_gender_in_an_unissued_range(self):
        for _ in range(300):
            person = self.people.vietnamese(ages=(18, 70))
            self.assertTrue(people.valid_cccd(person.document_number, person.date_of_birth, person.gender), person)
            self.assertNotIn(person.document_number[:3], people.PROVINCES)
            self.assertTrue(person.address.endswith(people.PROVINCES[person.province][0]), person)
            self.assertTrue(18 <= age(person.date_of_birth) <= 70, person)
            self.assertTrue(people.valid_vn_mobile(person.phone), person.phone)
            self.assertRegex(person.email, r'^[a-z0-9.]+@example\.test$')

    def test_no_contact_can_reach_a_real_person(self):
        crowd = [self.people.vietnamese() for _ in range(100)] + [self.people.foreign(c) for c in people.FOREIGN for _ in range(10)]
        for person in crowd:
            self.assertTrue(person.email.endswith('@example.test'), person.email)
            if person.nationality == 'VN':
                self.assertIn(person.phone[:4], people.RETIRED_MOBILE_PREFIXES)
                self.assertEqual(len(person.phone), 11)
            else:
                self.assertTrue(person.phone.startswith('+990'), person.phone)
        for company in people.COMPANIES:
            self.assertTrue(company['accounts'].endswith('@example.test'), company)

    def test_century_digit_tracks_birth_year(self):
        self.assertEqual(people.cccd_gender_century('male', 1999), 0)
        self.assertEqual(people.cccd_gender_century('female', 1999), 1)
        self.assertEqual(people.cccd_gender_century('male', 2004), 2)
        self.assertEqual(people.cccd_gender_century('female', 2004), 3)
        self.assertFalse(people.valid_cccd('098190123456', date(1990, 1, 2), 'male'))
        self.assertFalse(people.valid_cccd('048090527316', date(1990, 1, 2), 'male'))  # a real province code
        self.assertTrue(people.valid_cccd('098090527316', date(1990, 1, 2), 'male'))

    def test_names_documents_and_phones_never_repeat(self):
        crowd = [self.people.vietnamese() for _ in range(250)] + [self.people.foreign(c) for c in people.FOREIGN for _ in range(4)]
        for field in ['full_name', 'document_number', 'phone']:
            values = [getattr(p, field) for p in crowd]
            self.assertEqual(len(values), len(set(values)), field)

    def test_phone_rules_reject_runs_and_unknown_prefixes(self):
        self.assertFalse(people.valid_vn_mobile('01621234567'))
        self.assertFalse(people.valid_vn_mobile('01628888512'))
        self.assertFalse(people.valid_vn_mobile('0905172946'))  # a live 10-digit number
        self.assertFalse(people.valid_vn_mobile('01305172946'))  # 0130 was never a mobile prefix
        self.assertTrue(people.valid_vn_mobile('01625172946'))

    def test_foreign_passports_follow_the_issuing_country(self):
        for country in people.FOREIGN:
            for _ in range(40):
                person = self.people.foreign(country)
                self.assertEqual(person.nationality, country)
                self.assertTrue(people.valid_passport(country, person.document_number), (country, person.document_number))
                self.assertRegex(person.phone, r'^\+990\d{9}$')
                self.assertGreaterEqual(age(person.date_of_birth), 18)

    def test_children_share_the_family_and_carry_no_document(self):
        parent = self.people.vietnamese(gender='female', ages=(32, 45))
        child = self.people.child(parent)
        self.assertEqual(child.full_name.split()[0], parent.full_name.split()[0])
        self.assertLess(age(child.date_of_birth), 14)
        self.assertEqual(child.document_number, '')

    def test_a_child_never_takes_a_name_already_given(self):
        # Without a document the name tells a room's guests apart: a child named like a parent is one person twice.
        parents = [self.people.vietnamese(gender='male')] + [self.people.foreign(c, gender='male') for c in people.FOREIGN]
        names = {p.full_name for p in parents}
        for parent in parents:
            for _ in range(6):
                child = self.people.child(parent)
                self.assertNotIn(child.full_name, names)
                names.add(child.full_name)

    def test_every_nationality_has_a_table_a_city_and_a_passport_shape(self):
        for country, spec in people.FOREIGN.items():
            for key in ('family', 'male', 'female', 'family_first', 'city'):
                self.assertIn(key, spec, country)
            self.assertIn(country, people.COUNTRY_NAMES)
            self.assertIn(country, people.PASSPORT)
            for given in spec['male'] + spec['female']:
                self.assertNotIn(' ', given, f'{country}: a given name with a space cannot be part of the e-mail address')

    def test_a_family_out_of_names_fails_loudly(self):
        parent = self.people.foreign('KR', gender='male')
        family = parent.full_name.split()[0]
        self.people.names.update(f'{family} {first}' for gender in people.GENDERS for first in people.FOREIGN['KR'][gender])
        with self.assertRaisesRegex(ValueError, 'no unused name'):
            self.people.child(parent)

    def test_same_seed_same_people(self):
        again = people.People(seed=7, today=TODAY)
        self.assertEqual([self.people.vietnamese() for _ in range(20)], [again.vietnamese() for _ in range(20)])

    def test_company_tax_codes_carry_a_valid_check_digit(self):
        for company in people.COMPANIES:
            self.assertTrue(people.valid_tax_code(company['tax_code']), company)
        self.assertFalse(people.valid_tax_code('9900002014'))


if __name__ == '__main__':
    unittest.main()
