"""Deterministic, plausible guest identities for the development replay.

Every value is fictional. Contacts and Vietnamese identity numbers sit in ranges nobody can be issued, so none
reaches or names a real person, while keeping the shape desk screens and validation expect:
- CCCD (12 digits): province code + gender/century digit + birth year (YY) + 6 random digits, where the province
  code is one no province carries (097-099), so no citizen card has it;
- Vietnamese mobiles: the 11-digit 01x numbers retired in 2018 (every subscriber moved to 10 digits), never a run
  such as 1234 or 8888;
- foreign phones: the ITU spare country code +990, assigned to no country;
- e-mail: the reserved .test domain (RFC 6761), which has no mailboxes;
- passports: the shape each issuing country prints (no country publishes a range it never issues);
- companies: obviously invented names whose 10-digit tax codes carry a valid check digit in a range not issued.
"""
from dataclasses import dataclass
from datetime import date, timedelta
import random
import re
import unicodedata

GENDERS = ('female', 'male')

# CCCD birth-province codes whose province name did not change in the 2025 merger, with wards that exist today.
PROVINCES = {
    '001': ('Hà Nội', ['Ba Đình', 'Hoàn Kiếm', 'Cầu Giấy', 'Đống Đa', 'Hai Bà Trưng', 'Tây Hồ', 'Thanh Xuân', 'Long Biên']),
    '079': ('TP. Hồ Chí Minh', ['Sài Gòn', 'Bến Thành', 'Tân Định', 'Gia Định', 'Phú Nhuận', 'Tân Bình', 'Bình Thạnh']),
    '048': ('Đà Nẵng', ['Hải Châu', 'Thanh Khê', 'Sơn Trà', 'An Hải', 'Ngũ Hành Sơn', 'Hòa Cường', 'Cẩm Lệ', 'Liên Chiểu']),
    '046': ('Huế', ['Thuận Hóa', 'Phú Xuân', 'Kim Long', 'Vỹ Dạ', 'An Cựu']),
    '031': ('Hải Phòng', ['Hồng Bàng', 'Lê Chân', 'Ngô Quyền', 'Hải An']),
    '038': ('Thanh Hóa', ['Hạc Thành', 'Sầm Sơn', 'Quảng Phú']),
    '040': ('Nghệ An', ['Thành Vinh', 'Trường Vinh', 'Vinh Hưng', 'Cửa Lò']),
    '051': ('Quảng Ngãi', ['Cẩm Thành', 'Nghĩa Lộ', 'Trương Quang Trọng']),
    '056': ('Khánh Hòa', ['Nha Trang', 'Bắc Nha Trang', 'Nam Nha Trang', 'Cam Ranh']),
    '064': ('Gia Lai', ['Quy Nhơn', 'Pleiku', 'Quy Nhơn Nam']),
    '066': ('Đắk Lắk', ['Buôn Ma Thuột', 'Tân Lập', 'Thành Nhất']),
    '068': ('Lâm Đồng', ['Xuân Hương - Đà Lạt', 'Lâm Viên - Đà Lạt', 'Cam Ly - Đà Lạt']),
    '092': ('Cần Thơ', ['Ninh Kiều', 'Cái Khế', 'Tân An', 'Bình Thủy']),
    '045': ('Quảng Trị', ['Đồng Hới', 'Đông Hà', 'Nam Đông Hà']),
}
# Guests of a Đà Nẵng hotel come mostly from the big cities and the central coast.
PROVINCE_WEIGHTS = {'001': 18, '079': 22, '048': 14, '046': 8, '031': 4, '038': 4, '040': 6, '051': 5, '056': 4,
                    '064': 4, '066': 3, '068': 3, '092': 3, '045': 4}
STREETS = ['Trần Phú', 'Lê Lợi', 'Nguyễn Huệ', 'Hai Bà Trưng', 'Quang Trung', 'Lý Thường Kiệt', 'Nguyễn Trãi',
           'Lê Duẩn', 'Hùng Vương', 'Phan Chu Trinh', 'Nguyễn Văn Linh', 'Hoàng Diệu', 'Trần Hưng Đạo',
           'Điện Biên Phủ', 'Nguyễn Thị Minh Khai', 'Lê Thánh Tôn', 'Phan Đình Phùng', 'Võ Văn Kiệt', 'Ngô Quyền']

FAMILY = {'Nguyễn': 38, 'Trần': 11, 'Lê': 9, 'Phạm': 7, 'Hoàng': 5, 'Huỳnh': 3, 'Phan': 4, 'Vũ': 4, 'Võ': 3,
          'Đặng': 2, 'Bùi': 2, 'Đỗ': 2, 'Hồ': 1, 'Ngô': 1, 'Dương': 1, 'Lý': 1}
MIDDLE = {
    'male': ['Văn', 'Hữu', 'Đức', 'Minh', 'Quốc', 'Thanh', 'Hoàng', 'Gia', 'Công', 'Duy', 'Xuân', 'Anh', 'Trọng'],
    'female': ['Thị', 'Ngọc', 'Thu', 'Thanh', 'Minh', 'Kim', 'Bảo', 'Khánh', 'Mỹ', 'Hồng', 'Phương', 'Diệu',
               'Thị Bích', 'Thị Thu', 'Thị Kim', 'Ngọc Bảo'],
}
GIVEN = {
    'male': ['Anh', 'Bảo', 'Cường', 'Dũng', 'Duy', 'Đạt', 'Hải', 'Hiếu', 'Huy', 'Hùng', 'Khoa', 'Khôi', 'Kiên',
             'Long', 'Lộc', 'Nam', 'Nghĩa', 'Phong', 'Phúc', 'Quân', 'Quang', 'Sơn', 'Tài', 'Thắng', 'Thành',
             'Thịnh', 'Trung', 'Tùng', 'Tuấn', 'Vinh', 'Việt', 'Hậu', 'Tâm', 'Toàn'],
    'female': ['An', 'Anh', 'Châu', 'Chi', 'Diệp', 'Dung', 'Giang', 'Hà', 'Hạnh', 'Hằng', 'Hiền', 'Hoa', 'Huyền',
               'Hương', 'Lan', 'Linh', 'Loan', 'Mai', 'My', 'Nga', 'Ngân', 'Ngọc', 'Nhung', 'Oanh', 'Phương',
               'Quyên', 'Tâm', 'Thảo', 'Thủy', 'Trang', 'Trâm', 'Uyên', 'Vy', 'Yến'],
}
# CCCD province codes that no province carries.
UNISSUED_PROVINCE_CODES = ('097', '098', '099')
# The 11-digit mobile prefixes retired in 2018, when every subscriber moved to a 10-digit number.
RETIRED_MOBILE_PREFIXES = ['0120', '0121', '0122', '0123', '0124', '0125', '0126', '0127', '0128', '0129', '0162',
                           '0163', '0164', '0165', '0166', '0167', '0168', '0169', '0186', '0188', '0199']
# E.164 spare country code: no country has it, so no foreign subscriber can be reached on it.
SPARE_COUNTRY_CODE = '+990'
MAIL_DOMAIN = 'example.test'

FOREIGN = {
    'KR': dict(family=['Kim', 'Lee', 'Park', 'Choi', 'Jung', 'Kang', 'Cho', 'Yoon', 'Jang', 'Lim'],
               male=['Jun-seo', 'Do-hyun', 'Ji-hoon', 'Seung-woo', 'Hyun-woo', 'Tae-yang', 'Min-seok'],
               female=['Seo-yeon', 'Ji-yeon', 'Ha-eun', 'Min-ji', 'Su-bin', 'Ye-jin', 'Da-eun'],
               family_first=True, city='Seoul'),
    'JP': dict(family=['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Nakamura', 'Kato'],
               male=['Haruki', 'Ren', 'Sota', 'Yuto', 'Kaito', 'Daiki'],
               female=['Yui', 'Aoi', 'Hina', 'Mei', 'Sakura', 'Rin'],
               family_first=True, city='Osaka'),
    'AU': dict(family=['Wilson', 'Taylor', 'Walker', 'Harris', 'Mitchell', 'Thompson', 'Kelly'],
               male=['James', 'Liam', 'Noah', 'Jack', 'Thomas', 'Lachlan'],
               female=['Charlotte', 'Amelia', 'Isla', 'Chloe', 'Grace', 'Matilda'],
               family_first=False, city='Melbourne'),
    'US': dict(family=['Johnson', 'Miller', 'Davis', 'Anderson', 'Clark', 'Brown', 'Parker'],
               male=['Michael', 'Daniel', 'Ethan', 'Ryan', 'Andrew'],
               female=['Olivia', 'Emily', 'Sarah', 'Megan', 'Hannah'],
               family_first=False, city='Seattle'),
    'FR': dict(family=['Martin', 'Bernard', 'Dubois', 'Moreau', 'Laurent', 'Girard'],
               male=['Lucas', 'Hugo', 'Louis', 'Antoine', 'Julien'],
               female=['Charlotte', 'Camille', 'Léa', 'Chloé', 'Manon'],
               family_first=False, city='Lyon'),
    'DE': dict(family=['Schneider', 'Fischer', 'Weber', 'Becker', 'Hoffmann', 'Wagner'],
               male=['Lukas', 'Jonas', 'Felix', 'Paul', 'Tobias'],
               female=['Emma', 'Hannah', 'Lena', 'Sophie', 'Mia'],
               family_first=False, city='Hamburg'),
    'CN': dict(family=['Chen', 'Wang', 'Zhang', 'Liu', 'Yang', 'Zhao'],
               male=['Yu', 'Hao', 'Jun', 'Wei', 'Tao'],
               female=['Jing', 'Xin', 'Yan', 'Ying', 'Lin'],
               family_first=True, city='Thượng Hải'),
}
COUNTRY_NAMES = {'KR': 'Hàn Quốc', 'JP': 'Nhật Bản', 'AU': 'Úc', 'US': 'Hoa Kỳ', 'FR': 'Pháp', 'DE': 'Đức',
                 'CN': 'Trung Quốc'}
PASSPORT = {
    'KR': re.compile(r'M\d{8}'),
    'JP': re.compile(r'T[A-Z]\d{7}'),
    'DE': re.compile(r'[CFGHJK][CFGHJKLMNPRTVWXYZ0-9]{8}'),
    'FR': re.compile(r'\d{2}[A-Z]{2}\d{5}'),
    'AU': re.compile(r'[NP][A-Z]?\d{7}'),
    'US': re.compile(r'\d{9}'),
    'CN': re.compile(r'E\d{8}'),
}
# Fictional companies. Tax codes sit in the unissued 99000020xx block and still pass
# the Vietnamese MST check digit.
COMPANIES = [
    dict(key='C1', name='Công ty TNHH Giải pháp Vận tải Sơn Trà Xanh', tax_code='9900002013',
         address='25 Lê Văn Duyệt, P. An Hải, Đà Nẵng', accounts='ketoan.sontraxanh@example.test'),
    dict(key='C2', name='Công ty CP Lữ hành Ngân Hà Miền Trung', tax_code='9900002020',
         address='112 Nguyễn Văn Linh, P. Thanh Khê, Đà Nẵng', accounts='ketoan.nganhatravel@example.test'),
    dict(key='C3', name='Công ty TNHH Kỹ thuật Điện Lam Phương', tax_code='9900002038',
         address='8 Phạm Văn Đồng, P. Hòa Cường, Đà Nẵng', accounts='ketoan.lamphuong@example.test'),
]
MST_WEIGHTS = (31, 29, 23, 19, 17, 13, 7, 5, 3)


@dataclass(frozen=True)
class Person:
    full_name: str
    gender: str
    date_of_birth: date
    nationality: str
    document_number: str
    phone: str
    email: str
    address: str
    province: str = ''  # birth-province code of a Vietnamese guest (PROVINCES); their address lies there


def ascii_fold(text):
    text = text.replace('Đ', 'D').replace('đ', 'd')
    return ''.join(c for c in unicodedata.normalize('NFD', text) if not unicodedata.combining(c))


def has_run(digits, length=4):
    """True when the digits hold `length` equal or consecutive (up or down) digits in a row."""
    for start in range(len(digits) - length + 1):
        window = [int(d) for d in digits[start:start + length]]
        steps = {b - a for a, b in zip(window, window[1:])}
        if len(steps) == 1 and steps.pop() in (-1, 0, 1):
            return True
    return False


def cccd_gender_century(gender, year):
    if not 1900 <= year <= 2099:
        raise ValueError('CCCD covers births 1900-2099 only')
    return (0 if year < 2000 else 2) + (1 if gender == 'female' else 0)


def valid_cccd(number, date_of_birth, gender):
    return (re.fullmatch(r'\d{12}', number) is not None and number[:3] in UNISSUED_PROVINCE_CODES
            and int(number[3]) == cccd_gender_century(gender, date_of_birth.year)
            and number[4:6] == f'{date_of_birth.year % 100:02d}' and number[6:] != '000000')


def valid_vn_mobile(phone):
    return (re.fullmatch(r'01\d{9}', phone) is not None and phone[:4] in RETIRED_MOBILE_PREFIXES
            and not has_run(phone[4:]))


def valid_passport(country, number):
    return PASSPORT[country].fullmatch(number) is not None


def mst_check_digit(first_nine):
    remainder = 10 - sum(int(d) * w for d, w in zip(first_nine, MST_WEIGHTS)) % 11
    return None if remainder == 10 else remainder


def valid_tax_code(code):
    return re.fullmatch(r'\d{10}', code) is not None and mst_check_digit(code[:9]) == int(code[9])


class People:
    """One generator per replay; the same seed yields the same people in the same order."""

    def __init__(self, seed, today):
        self.random = random.Random(seed)
        self.today = today
        self.names = set()
        self.documents = set()
        self.phones = set()

    def _pick(self, weights):
        keys = list(weights)
        return self.random.choices(keys, [weights[k] for k in keys])[0]

    def _birth(self, ages):
        low, high = ages
        oldest = self.today.replace(year=self.today.year - high - 1) + timedelta(days=1)
        youngest = self.today.replace(year=self.today.year - low)
        return oldest + timedelta(days=self.random.randrange((youngest - oldest).days + 1))

    def _digits(self, count):
        while True:
            digits = ''.join(str(self.random.randrange(10)) for _ in range(count))
            if not has_run(digits) and digits != '0' * count:
                return digits

    def vn_mobile(self):
        while True:
            phone = self.random.choice(RETIRED_MOBILE_PREFIXES) + self._digits(7)
            if phone not in self.phones:
                self.phones.add(phone)
                return phone

    def _unique_document(self, make):
        while True:
            number = make()
            if number not in self.documents:
                self.documents.add(number)
                return number

    def vietnamese(self, gender=None, ages=(22, 62), province=None, family=None, name=None):
        gender = gender or self.random.choice(GENDERS)
        born = self._birth(ages)
        while name is None:
            middles = MIDDLE[gender]
            if gender == 'female' and born.year >= 1992:
                middles = [m for m in middles if not m.startswith('Thị')] + ['Thị']
            candidate = ' '.join([family or self._pick(FAMILY), self.random.choice(middles), self.random.choice(GIVEN[gender])])
            if candidate not in self.names and len(set(candidate.split())) == len(candidate.split()):
                name = candidate
        self.names.add(name)
        code = province or self._pick(PROVINCE_WEIGHTS)
        city, wards = PROVINCES[code]
        prefix = f'{self.random.choice(UNISSUED_PROVINCE_CODES)}{cccd_gender_century(gender, born.year)}{born.year % 100:02d}'
        number = self._unique_document(lambda: prefix + self._digits(6))
        house = f'{self.random.randrange(2, 260)}' + self.random.choice(['', '', '', '/4', '/12', 'A'])
        address = f'{house} {self.random.choice(STREETS)}, P. {self.random.choice(wards)}, {city}'
        given = ascii_fold(name.split()[-1]).lower()
        family_ascii = ascii_fold(name.split()[0]).lower()
        email = self.random.choice([f'{given}.{family_ascii}{born.year % 100:02d}', f'{given}{family_ascii}{born.day:02d}',
                                    f'{family_ascii}{given}.{self.random.randrange(10, 99)}']) + '@' + MAIL_DOMAIN
        return Person(name, gender, born, 'VN', number, self.vn_mobile(), email, address, code)

    def _passport(self, country):
        letters = 'ABCDEFGHJKLMNPRSTUVWXYZ'
        consonants = 'CFGHJKLMNPRTVWXYZ'
        r = self.random
        if country == 'KR':
            return 'M' + self._digits(8)
        if country == 'JP':
            return 'T' + r.choice(letters) + self._digits(7)
        if country == 'DE':
            return r.choice('CFGHJK') + ''.join(r.choice(consonants + '0123456789') for _ in range(8))
        if country == 'FR':
            return f'{r.randrange(10, 99)}{r.choice(letters)}{r.choice(letters)}' + self._digits(5)
        if country == 'AU':
            return r.choice('NP') + r.choice(['', r.choice(letters)]) + self._digits(7)
        if country in ('US', 'GB', 'TW', 'RU'):
            return str(r.randrange(1, 10)) + self._digits(8)
        if country == 'SG':
            return r.choice('EK') + self._digits(7) + r.choice(letters)
        return 'E' + self._digits(8)

    def _foreign_phone(self):
        while True:
            phone = SPARE_COUNTRY_CODE + self._digits(9)
            if phone not in self.phones:
                self.phones.add(phone)
                return phone

    def foreign(self, country, gender=None, ages=(24, 64), family=None):
        spec = FOREIGN[country]
        gender = gender or self.random.choice(GENDERS)
        while True:
            last = family or self.random.choice(spec['family'])
            first = self.random.choice(spec[gender])
            name = f'{last} {first}' if spec['family_first'] else f'{first} {last}'
            if name not in self.names:
                self.names.add(name)
                break
        local = ascii_fold(f'{first}.{last}').lower().replace('-', '')
        email = f'{local}{self.random.randrange(10, 99)}@{MAIL_DOMAIN}'
        number = self._unique_document(lambda: self._passport(country))
        address = f'{spec["city"]}, {COUNTRY_NAMES[country]}'
        return Person(name, gender, self._birth(ages), country, number, self._foreign_phone(), email, address)

    def child(self, parent, ages=(3, 11)):
        """A child sharing the parent's family name, address and nationality; children carry no document here.

        Like every other person, a child's name is new: without a document, the name is what tells two guests of a
        room apart, so the backend takes a child named like their parent for the same person listed twice.
        """
        born = self._birth(ages)
        candidates = []
        for gender in GENDERS:
            if parent.nationality == 'VN':
                family = parent.full_name.split()[0]
                candidates += [(gender, f'{family} {middle} {given}') for middle in MIDDLE[gender] if 'Thị' not in middle
                               for given in GIVEN[gender]]
            else:
                spec = FOREIGN[parent.nationality]
                last = parent.full_name.split()[0 if spec['family_first'] else -1]
                candidates += [(gender, f'{last} {first}' if spec['family_first'] else f'{first} {last}')
                               for first in spec[gender]]
        self.random.shuffle(candidates)
        free = [(g, n) for g, n in candidates if n not in self.names and len(set(n.split())) == len(n.split())]
        if not free:
            raise ValueError(f'no unused name is left for a child of {parent.full_name}')
        gender, name = free[0]
        self.names.add(name)
        return Person(name, gender, born, parent.nationality, '', '', '', parent.address, parent.province)

    def company_contact(self, company, gender=None, name=None):
        return self.vietnamese(gender=gender, ages=(28, 55), province='048', name=name)
