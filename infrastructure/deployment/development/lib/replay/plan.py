"""The replay schedule: who books which room, and in which slot each step happens.

Pure data; run.py turns it into API calls. A slot is (day, name) with app-time hours:
  S0 = first day 10:00 (opening bookings, retention, goods receipt)
  S1 = 07:30 (shift start, cash open, checkouts, cleaning, same-day bookings)
  S2 = 14:20 (check-ins after the 14:00 check-in time, guest requests, accountant)
  S3 = 20:30 (late arrivals and walk-ins, cash close)
  F  = the replay's end on the business date: wall time, or 09:00 when replaying an earlier date
Departures leave in two morning waves (WAVES), so inspections and cleaning spread over the morning; the business date
plays the same day up to the replay's end. Stays never straddle a policy edge: checkouts happen before the 12:00
check-out time and check-ins after 14:00, except one approved late check-out on the business date whose room is not
sold again that night.
"""
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
import random

from .people import COMPANIES, FOREIGN, People

ZONE = timezone(timedelta(hours=7))
SLOT_TIMES = {'S0': time(10, 0), 'S1': time(7, 30), 'S2': time(14, 20), 'S3': time(20, 30), 'F': time(9, 0)}
SLOT_ORDER = {'S0': 0, 'S1': 1, 'S2': 2, 'S3': 3, 'F': 4}
# Departure waves: (earliest time, spread in minutes). 0 and 1 are the morning; 2 is the approved late check-out.
WAVES = {0: (time(7, 40), 20), 1: (time(9, 45), 45), 2: (time(13, 0), 30)}
ROOM_TYPES = {'DOUBLE': 'dev-room-type-a', 'SINGLE': 'dev-room-type-a-single', 'SUITE': 'dev-room-type-a-suite'}
CAPACITY = {'DOUBLE': (2, 1), 'SINGLE': (1, 0), 'SUITE': (3, 2)}
OUT_OF_ORDER = '110'
SOURCES = {'DIRECT': 25, 'BOOKING_COM': 22, 'AGODA': 13, 'WALKIN': 10, 'ZALO': 12, 'FB': 8, 'WEBSITE': 10}
LEAD = {'DIRECT': (0, 10), 'BOOKING_COM': (1, 20), 'AGODA': (1, 18), 'ZALO': (1, 10), 'FB': (1, 10), 'WEBSITE': (2, 20)}
NIGHTS = {1: 20, 2: 33, 3: 24, 4: 12, 5: 7, 6: 4}
FOREIGN_MIX = {'KR': 7, 'AU': 3, 'JP': 3, 'US': 2, 'FR': 2, 'DE': 2, 'CN': 2}
NOTES = ['Đến muộn khoảng 21h', 'Khách xin phòng tầng cao, yên tĩnh', 'Cần thêm gối', 'Kỷ niệm ngày cưới',
         'Khách đi cùng em bé, xin thêm khăn', 'Xin check-in sớm nếu còn phòng', 'Khách ăn chay',
         'Đã chuyển khoản cọc, đối soát sau', 'Khách quen, ưu tiên phòng hướng phố']
# Requests are (category, content, evidence, completion note); the evidence names a photo set in run.EVIDENCE.
GUEST_REQUESTS = [
    ('supplies', 'Cho mình xin thêm 2 khăn tắm với ạ.', 'towels', 'Đã mang 2 khăn tắm lên phòng.'),
    ('supplies', 'Phòng hết nước suối rồi, gửi giúp mình 2 chai nhé.', 'water', 'Đã bổ sung 2 chai nước suối.'),
    ('supplies', 'Cho mình xin thêm một bộ bàn chải, kem đánh răng.', 'toothbrush', 'Đã đưa bộ bàn chải, kem đánh răng.'),
    ('house-keeping', 'Nhờ dọn phòng giúp mình trong lúc mình ra ngoài.', 'clean', 'Đã dọn phòng, thay khăn và đổ rác.'),
    ('house-keeping', 'Thay giúp mình ga giường, em bé làm đổ sữa.', 'clean', 'Đã thay ga, vỏ gối và tấm bảo vệ nệm.'),
    ('maintenance', 'Điều hòa phòng chạy yếu, không mát lắm.', 'aircon', 'Đã vệ sinh lưới lọc, điều hoà mát lại bình thường.'),
    ('maintenance', 'Vòi sen trong phòng tắm bị rỉ nước.', 'shower', 'Đã thay gioăng vòi sen, hết rỉ nước.'),
    ('complaint', 'Phòng bên cạnh hơi ồn sau 23h, nhờ lễ tân nhắc giúp.', 'corridor', 'Đã nhắc phòng bên cạnh giữ yên tĩnh.'),
    ('other', 'Cho mình mượn bàn ủi và cầu là quần áo.', 'iron', 'Đã mang bàn ủi và cầu là lên phòng.'),
    ('serving', 'Mang giúp mình một ấm trà nóng lên phòng.', 'tea', 'Đã mang ấm trà nóng lên phòng.'),
]
GUEST_REQUESTS_EN = [
    ('supplies', 'Could we have two more bath towels, please?', 'towels', 'Đã mang 2 khăn tắm lên phòng.'),
    ('supplies', 'Please bring two bottles of water to our room.', 'water', 'Đã bổ sung 2 chai nước suối.'),
    ('house-keeping', 'Please clean the room while we are out this afternoon.', 'clean', 'Đã dọn phòng, thay khăn và đổ rác.'),
    ('maintenance', 'The air conditioner is not cooling well.', 'aircon', 'Đã vệ sinh lưới lọc, điều hoà mát lại bình thường.'),
    ('other', 'Could we borrow an iron and an ironing board?', 'iron', 'Đã mang bàn ủi và cầu là lên phòng.'),
]
# What guests order from the minimart: (catalog item, quantity) baskets.
BASKETS = [(('dev-item-a-water', 2),), (('dev-item-a-noodle', 2),), (('dev-item-a-beer', 2), ('dev-item-a-water', 1)),
           (('dev-item-a-noodle', 1), ('dev-item-a-water', 2)), (('dev-item-a-coke', 2),),
           (('dev-item-a-peanuts', 1), ('dev-item-a-heineken', 2)), (('dev-item-a-cookies', 1), ('dev-item-a-tea', 2)),
           (('dev-item-a-toothbrush', 1),), (('dev-item-a-wine', 1),)]
# Internal tasks are (category, content, room code or None, evidence, completion note).
INTERNAL_TASKS = [
    ('supplies', 'Bổ sung khăn tắm và dầu gội cho xe đẩy tầng 2.', None, 'towel-rack', 'Đã bổ sung đủ khăn và dầu gội.'),
    ('supplies', 'Kiểm kê minibar các phòng tầng 3, bổ sung nước suối.', None, 'minibar', 'Đã kiểm kê và bổ sung minibar tầng 3.'),
    ('maintenance', 'Thay bóng đèn hành lang tầng 1 bị cháy.', None, 'light', 'Đã thay 2 bóng LED hành lang tầng 1.'),
    ('maintenance', 'Kiểm tra máy nước nóng phòng 205, khách báo nước lúc nóng lúc lạnh.', '205', 'shower',
     'Đã chỉnh lại van trộn, nước nóng ổn định.'),
    ('other', 'Giặt rèm cửa phòng 302 theo lịch định kỳ.', '302', 'curtains', 'Đã tháo giặt và treo lại rèm.'),
    ('house-keeping', 'Tổng vệ sinh sảnh và khu vực thang máy.', None, 'lobby', 'Đã lau sàn sảnh, kính và thang máy.'),
    ('complaint', 'Khách phòng 207 phản ánh wifi chập chờn, kiểm tra bộ phát tầng 2.', '207', 'wifi',
     'Đã khởi động lại bộ phát tầng 2, sóng ổn định.'),
]
# Tasks of these categories take half an hour or more; the rest are done within a quarter of an hour.
LONG_TASKS = {'house-keeping', 'maintenance'}
CASH_ENTRIES = [
    ('OUT', 'UTILITY', 120000, 'Mua 6 bình nước uống 20L cho quầy lễ tân'),
    ('OUT', 'UTILITY', 380000, 'Đổi bình gas bếp pha chế'),
    ('OUT', 'OTHER_OUT', 65000, 'Mua đá viên cho quầy bar'),
    ('OUT', 'OTHER_OUT', 150000, 'Mua văn phòng phẩm: giấy in hoá đơn, bút'),
    ('OUT', 'OTHER_OUT', 90000, 'Gửi phát nhanh hồ sơ cho công ty du lịch'),
    ('OUT', 'OTHER_OUT', 235000, 'Mua nước lau sàn và túi rác cho buồng phòng'),
    ('OUT', 'OTHER_OUT', 180000, 'Thay ruột vòi sen phòng 203'),
    ('OUT', 'OTHER_OUT', 95000, 'Thay bóng đèn LED hành lang tầng 2'),
    ('IN', 'OTHER_IN', 50000, 'Khách vãng lai gửi xe máy qua đêm'),
    ('IN', 'OTHER_IN', 200000, 'Thu tiền bồi thường khăn tắm bị hỏng'),
    ('IN', 'OTHER_IN', 100000, 'Thu tiền in ấn, photo tài liệu cho khách'),
]
# Bills the accountant pays by bank transfer: (days before the business date, group, amount, note).
BANK_EXPENSES = [
    (13, 'UTILITY', 1650000, 'Cước Internet và truyền hình VNPT tháng trước'),
    (11, 'UTILITY', 28460000, 'Tiền điện EVN Đà Nẵng kỳ tháng trước'),
    (10, 'UTILITY', 3215000, 'Tiền nước Dawaco kỳ tháng trước'),
    (9, 'SALARY', 3000000, 'Tạm ứng lương giữa tháng cho nhân viên buồng phòng'),
    (6, 'OTHER_OUT', 1250000, 'Bảo trì định kỳ thang máy quý này'),
    (4, 'OTHER_OUT', 2800000, 'Phí giặt là khăn, ga gối thuê ngoài nửa đầu tháng'),
    (2, 'SALARY', 2500000, 'Tạm ứng lương cho lễ tân ca tối'),
]
# The out-of-order air conditioner: the parts deposit is booked against its maintenance task.
REPAIR_DEPOSIT = (1500000, 'Đặt cọc máy nén điều hoà phòng 110 cho thợ Điện lạnh Hoà Khánh')
# Receivables carried over from the hotel's old books: (company key, total, days past due, settled, note).
OPENING_RECEIVABLES = [
    ('C2', 18600000, 45, 5000000, 'Số dư đầu kỳ: đoàn khách tháng trước của Lữ hành Ngân Hà chưa thanh toán đủ'),
    ('C1', 7350000, 74, 0, 'Số dư đầu kỳ: tiền phòng hội nghị khách hàng, chờ công ty duyệt chi'),
    ('C3', 4120000, 104, 0, 'Số dư đầu kỳ: hai phòng công tác, công ty hẹn thanh toán cùng đợt sau'),
]
# Hotel chat channels: (name, description, sort order, who follows it). The hotel starts with these three default
# channels (Communication Channel.defaults); the manager opens one only if it is missing.
CHANNELS = [
    ('Lễ tân', 'Trao đổi ca giữa lễ tân và quản lý', 1, ('manager', 'desk1', 'desk2')),
    ('Buồng phòng', 'Phòng cần dọn, đồ dùng và sự cố trong phòng', 2,
     ('manager', 'desk1', 'desk2', 'housekeeper1', 'housekeeper2', 'housekeeper3')),
    ('Toàn khách sạn', 'Thông báo chung của khách sạn', 3,
     ('manager', 'desk1', 'desk2', 'housekeeper1', 'housekeeper2', 'housekeeper3')),
]
# What is said in them besides the daily handovers: (days before the business date, slot, channel, who, text).
ANNOUNCEMENTS = [
    (13, 'S2', 'Toàn khách sạn', 'manager', 'Chào cả nhà, từ tuần này mình nhận và giao việc buồng phòng trên StayFlow. '
                                             'Có gì vướng cứ nhắn vào nhóm này nhé.'),
    (11, 'S1', 'Toàn khách sạn', 'manager', 'Nhắc cả nhà: khi khách trả phòng nhớ kiểm tra kỹ minibar và chụp ảnh '
                                             'trước khi báo xong.'),
    (9, 'S2', 'Buồng phòng', 'housekeeper3', 'Xe đẩy tầng 2 hết dầu gội, kho cấp giúp em 1 thùng nhé.'),
    (9, 'S1', 'Lễ tân', 'manager', 'Đoàn Ngân Hà nhận 2 phòng chiều nay, xuất hoá đơn công ty, các em lưu ý giúp chị.'),
    (6, 'S2', 'Toàn khách sạn', 'manager', 'Thứ Năm tuần sau có kiểm tra PCCC, các bạn dọn thông lối thoát hiểm '
                                            'các tầng giúp chị.'),
    (3, 'S2', 'Toàn khách sạn', 'manager', 'Phòng 110 hỏng máy nén điều hoà, đang chờ linh kiện. Tạm khoá bán '
                                            'phòng này đến khi có thông báo.'),
    (2, 'S1', 'Lễ tân', 'manager', 'Đoàn Sơn Trà Xanh nhận 4 phòng đôi chiều nay, thanh toán công nợ công ty, '
                                    'không thu tiền khách khi trả phòng.'),
]
# The second hotel, An Nhiên Riverside (dev-hotel-b), keeps its stays in an external PMS, so StayFlow holds only the
# registered room stays (the room turns occupied and the guest gets a QR). It is set up at the replay's end, on that
# clock: a few rooms in house, one arrival tomorrow, a guest asking for towels and a repair still in the pool (R7-25).
# In-house rooms: (room code, nights until check-out).
ANNHIEN_STAYS = [('102', 2), ('104', 1), ('201', 3), ('203', 2), ('206', 1)]
# Registered ahead for tomorrow 14:00: (room code, nights).
ANNHIEN_ARRIVAL = ('107', 2)
# The guest's request, which the housekeeper has taken: (room code, category, content).
ANNHIEN_REQUEST = ('201', 'supplies', 'Cho mình xin thêm 2 khăn tắm với ạ.')
# What the desk asked the housekeeping pool, still offered: (category, content, room code).
ANNHIEN_TASK = ('maintenance', 'Vòi sen phòng 105 chảy yếu, nhờ kiểm tra giúp trước khi bán phòng.', '105')
# Who follows each default channel, and what the team said: (channel, who, text).
ANNHIEN_MEMBERS = {'Lễ tân': ('manager', 'desk'), 'Buồng phòng': ('manager', 'desk', 'housekeeper'),
                   'Toàn khách sạn': ('manager', 'desk', 'housekeeper')}
ANNHIEN_MESSAGES = [
    ('Toàn khách sạn', 'manager', 'Chào cả nhà, An Nhiên bắt đầu nhận việc buồng phòng trên StayFlow từ hôm nay.'),
    ('Lễ tân', 'desk', 'Phòng 107 có khách đặt qua PMS, nhận phòng 14h ngày mai, em đã đăng ký QR sẵn.'),
    ('Buồng phòng', 'housekeeper', 'Em đang mang khăn lên phòng 201, xong em qua xem vòi sen phòng 105 ạ.'),
]
# Support tickets: (days before the business date, slot, ticket, step, who, category or status, text).
SUPPORT = [
    (12, 'S1', 'battery', 'open', 'manager', 'TECHNICAL', 'Điện thoại Android của nhân viên buồng phòng không nhận thông '
                                                    'báo nhiệm vụ khi tắt màn hình.'),
    (12, 'S2', 'battery', 'status', 'admin', 'ACCEPTED', None),
    (12, 'S2', 'battery', 'reply', 'admin', None, 'Chào chị Hương, máy đang bật tối ưu pin nên hệ thống dừng ứng dụng chạy '
                                            'nền. Chị vào Cài đặt > Pin, bỏ tối ưu pin cho ứng dụng StayFlow giúp em nhé.'),
    (11, 'S1', 'battery', 'reply', 'manager', None, 'Chị làm theo rồi, từ sáng nay máy nhận thông báo bình thường. Cảm ơn em.'),
    (11, 'S2', 'battery', 'status', 'admin', 'COMPLETED', None),
    (10, 'S2', 'contract', 'open', 'owner', 'OTHER', 'Nhờ bên mình gửi lại hợp đồng dịch vụ và hoá đơn phí phần mềm quý này '
                                                'cho kế toán khách sạn.'),
    (9, 'S1', 'contract', 'status', 'agency', 'ACCEPTED', None),
    (9, 'S1', 'contract', 'reply', 'agency', None, 'Dạ anh Tùng, bên em đã gửi bản scan hợp đồng và hoá đơn qua email kế '
                                             'toán của khách sạn, anh kiểm tra giúp em nhé.'),
    (8, 'S2', 'contract', 'status', 'agency', 'COMPLETED', None),
    (7, 'S1', 'receivable', 'open', 'manager', 'USAGE', 'Cho chị hỏi khi đoàn công ty trả phòng, chuyển phần tiền còn lại '
                                                  'sang công nợ công ty thì làm ở đâu?'),
    (7, 'S2', 'receivable', 'status', 'agency', 'ACCEPTED', None),
    (6, 'S1', 'receivable', 'reply', 'agency', None, 'Dạ chị Hương, chị mở folio của đặt phòng và chuyển phần còn lại sang '
                                               'công nợ công ty; kế toán theo dõi và thu ở mục Công nợ. Em đã gọi '
                                               'hướng dẫn lại cho lễ tân ca sáng ạ.'),
    (6, 'S2', 'receivable', 'status', 'agency', 'COMPLETED', None),
    (5, 'S2', 'room-map', 'open', 'owner', 'FEEDBACK', 'Đề xuất: sơ đồ phòng có thêm bộ lọc nhanh các phòng sắp trả trong '
                                                 'ngày để buồng phòng chuẩn bị trước.'),
    (4, 'S1', 'room-map', 'status', 'admin', 'ACCEPTED', None),
    (4, 'S1', 'room-map', 'reply', 'admin', None, 'Cảm ơn anh Tùng, đội sản phẩm đã ghi nhận đề xuất và đưa vào danh sách '
                                            'xem xét cho các bản cập nhật tới.'),
    (2, 'S2', 'report', 'open', 'manager', 'USAGE', 'Cho chị hỏi cách xuất báo cáo doanh thu theo nguồn đặt phòng ra Excel '
                                              'để gửi anh Tùng.'),
    (3, 'S1', 'overview', 'open', 'agency', 'SUGGESTION', 'Đề xuất trang tổng quan của đại lý hiển thị nhanh công suất phòng '
                                                    'hôm nay của từng khách sạn.'),
]


@dataclass(frozen=True)
class Room:
    code: str
    id: str
    kind: str


@dataclass
class Line:
    room: Room
    people: list


@dataclass
class Extra:
    day: date
    slot: str
    kind: str          # request | order | laundry | airport
    line: int
    detail: tuple = ()
    escalate: bool = False   # nobody claims the request in time, so reception assigns it
    release: bool = False    # the day housekeeper takes it, then hands it back to the pool


@dataclass
class Booking:
    key: str
    source: str
    booker: object
    arrival: date
    nights: int
    lines: list
    created: tuple
    outcome: str = 'stay'          # stay | no_show | cancel_fee | cancel_free
    walk_in: bool = False
    late: bool = False
    pwa_group: bool = False
    purpose: str = 'leisure'
    deposit: bool = False
    voucher: str = None
    note: str = None
    company: dict = None
    cancel: tuple = None
    settle: str = 'CASH'
    extras: list = field(default_factory=list)
    minibar: bool = False
    guest_checkout: bool = False   # the guest asks to check out from the guest page before coming down
    wave: int = 0                  # departure wave (WAVES); 2 is the approved late check-out on the business date

    @property
    def departure(self):
        return self.arrival + timedelta(days=self.nights)

    @property
    def check_in(self):
        return (self.arrival, 'S3' if self.late else 'S2')


@dataclass
class Plan:
    today: date
    first: date
    days: list
    rooms: list
    bookings: list
    out_of_order: date

    def slots(self):
        """Every slot in order, with its app time; F is last."""
        out = [(self.first - timedelta(days=6), 'S0')]
        for day in self.days:
            out += [(day, 'S1'), (day, 'S2'), (day, 'S3')]
        return out + [(self.today, 'F')]


def at(day, slot):
    return datetime.combine(day, SLOT_TIMES[slot], ZONE)


def slot_key(day, slot):
    return (day, SLOT_ORDER[slot])


def catalog_rooms():
    rooms = []
    for floor in (1, 2, 3):
        for number in range(1, 11):
            code = str(floor * 100 + number)
            rooms.append(Room(code, 'dev-room-a' if code == '101' else f'dev-room-a-{code}',
                              {1: 'DOUBLE', 2: 'SINGLE', 0: 'SUITE'}[number % 3]))
    return rooms


class Calendar:
    """Room-nights already promised. A booking holds its room from arrival night to the night before departure."""

    def __init__(self, rooms, out_of_order):
        self.rooms = rooms
        self.taken = {room.code: set() for room in rooms}
        self.out_of_order = out_of_order

    def free(self, room, arrival, nights):
        stay = {arrival + timedelta(days=i) for i in range(nights)}
        if room.code == OUT_OF_ORDER and max(stay) >= self.out_of_order:
            return False
        return not (stay & self.taken[room.code])

    def hold(self, room, arrival, nights):
        if not self.free(room, arrival, nights):
            raise ValueError(f'Room {room.code} is not free from {arrival} for {nights} nights')
        self.taken[room.code] |= {arrival + timedelta(days=i) for i in range(nights)}

    def sold(self, night):
        return sum(night in nights for nights in self.taken.values())

    def sellable(self, night):
        return len(self.rooms) - (1 if night >= self.out_of_order else 0)


def weighted(rng, weights):
    keys = list(weights)
    return rng.choices(keys, [weights[k] for k in keys])[0]


class Planner:
    def __init__(self, today, history_days=14, seed=None):
        self.today = today
        self.first = today - timedelta(days=history_days)
        self.rng = random.Random(seed if seed is not None else int(today.strftime('%Y%m%d')))
        self.people = People(self.rng.randrange(1 << 30), today)
        self.rooms = catalog_rooms()
        self.out_of_order = today - timedelta(days=3)
        self.calendar = Calendar(self.rooms, self.out_of_order)
        self.bookings = []
        self.past_bookers = []

    # ---------------------------------------------------------------- occupancy target per night
    def target(self, night):
        """Share of sellable rooms to fill: a ramp-up on the first two nights, busier weekends, tapering future."""
        offset = (night - self.today).days
        if offset < 0:
            since = (night - self.first).days
            base = 0.45 if since == 0 else 0.56 if since == 1 else 0.66
            weekend = 0.08 if night.weekday() in (4, 5) else 0.0
            return min(0.8, base + weekend + self.rng.uniform(-0.04, 0.04))
        if offset == 0:
            return 0.72
        return max(0.35, 0.64 - 0.035 * offset)

    # ---------------------------------------------------------------- people
    def party(self, kind, foreign):
        adults_max, children_max = CAPACITY[kind]
        adults = 1 if kind == 'SINGLE' else self.rng.choices([1, 2, 3][:adults_max], [25, 65, 10][:adults_max])[0]
        children = 0
        if children_max and adults >= 2 and self.rng.random() < (0.45 if kind == 'SUITE' else 0.12):
            children = self.rng.randint(1, children_max)
        lead = self.people.foreign(foreign) if foreign else self.people.vietnamese(ages=(24, 62))
        people = [lead]
        for _ in range(adults - 1):
            if foreign:
                people.append(self.people.foreign(foreign, gender='female' if lead.gender == 'male' else 'male',
                                                  family=lead.full_name.split()[0 if FOREIGN[foreign]['family_first'] else -1]))
            else:
                people.append(self.people.vietnamese(gender='female' if lead.gender == 'male' else 'male', ages=(24, 62),
                                                     province=lead.province))
        father = next((p for p in people if p.gender == 'male'), lead)
        people += [self.people.child(father) for _ in range(children)]
        return people

    # ---------------------------------------------------------------- allocation
    def pick_any(self, arrival, nights, avoid=()):
        rooms = [r for r in self.rooms if r not in avoid and self.calendar.free(r, arrival, nights)]
        return self.rng.choice(rooms) if rooms else None

    def pick_room(self, kind, arrival, nights, avoid=()):
        rooms = [r for r in self.rooms if r.kind == kind and r not in avoid and self.calendar.free(r, arrival, nights)]
        return self.rng.choice(rooms) if rooms else None

    def created_slot(self, source, arrival):
        if source == 'WALKIN':
            return None
        low, high = LEAD[source]
        day = arrival - timedelta(days=self.rng.randint(low, high))
        if day < self.first:
            return (self.first - timedelta(days=6), 'S0')
        if day >= self.today:
            return (self.today, 'S1')    # booked on the business date: by the morning desk, or at the end if earlier
        return (day, 'S1' if day == arrival else self.rng.choice(['S1', 'S2']))

    def add(self, booking):
        for line in booking.lines:
            self.calendar.hold(line.room, booking.arrival, booking.nights)
        booking.key = f'B{len(self.bookings) + 1:03d}'
        self.bookings.append(booking)
        return booking

    def regular(self, arrival):
        source = weighted(self.rng, SOURCES)
        if arrival >= self.today and source == 'WALKIN':
            source = 'DIRECT'
        foreign = weighted(self.rng, FOREIGN_MIX) if source in ('BOOKING_COM', 'AGODA', 'WEBSITE', 'WALKIN') and \
            self.rng.random() < 0.38 else None
        nights = weighted(self.rng, NIGHTS)
        count = self.rng.choices([1, 2, 3], [85, 12, 3])[0]
        kinds = [weighted(self.rng, {'DOUBLE': 45, 'SINGLE': 25, 'SUITE': 30}) for _ in range(count)]
        lines = []
        for kind in kinds:
            used = [line.room for line in lines]
            room = None
            # The first room may shorten the stay to fit; later rooms must fit the stay as it is.
            for length in range(nights, 0 if not lines else nights - 1, -1):
                room = self.pick_room(kind, arrival, length, used) or self.pick_any(arrival, length, used)
                if room:
                    nights = length
                    break
            if room is None:
                break
            lines.append(Line(room, self.party(room.kind, foreign)))
        if not lines:
            return None
        booker = lines[0].people[0]
        if foreign is None and self.past_bookers and self.rng.random() < 0.1:
            regular = self.rng.choice(self.past_bookers)
            if not self.staying(regular, arrival, nights):
                booker = regular
                lines[0].people[0] = regular
        booking = Booking('', source, booker, arrival, nights, lines, self.created_slot(source, arrival))
        booking.walk_in = source == 'WALKIN'
        booking.late = not booking.walk_in and self.rng.random() < 0.18
        if booking.walk_in:
            booking.late = self.rng.random() < 0.4
        booking.deposit = source in ('DIRECT', 'ZALO', 'FB', 'WEBSITE') and self.rng.random() < 0.7
        booking.purpose = 'family_event' if any(p.document_number == '' for l in lines for p in l.people) else \
            self.rng.choice(['leisure', 'leisure', 'leisure', 'business'])
        booking.pwa_group = not booking.walk_in and self.rng.random() < 0.15
        if source in ('WEBSITE', 'DIRECT') and self.rng.random() < 0.18:
            booking.voucher = 'WELCOME10'
        if self.rng.random() < 0.25:
            booking.note = self.rng.choice(NOTES) if not booking.late else 'Đến muộn khoảng 21h'
        elif booking.late:
            booking.note = 'Đến muộn khoảng 21h'
        booking.settle = self.settlement(source, foreign)
        booking.minibar = self.rng.random() < 0.12
        return self.add(booking)

    def staying(self, person, arrival, nights):
        """True when the person already holds a stay overlapping these nights."""
        departure = arrival + timedelta(days=nights)
        return any(b.arrival < departure and arrival < b.departure and b.outcome == 'stay'
                   and any(p.document_number == person.document_number for l in b.lines for p in l.people)
                   for b in self.bookings)

    def settlement(self, source, foreign):
        if source == 'AGODA' and self.rng.random() < 0.5:
            return 'OTA_COLLECT'
        if foreign:
            return weighted(self.rng, {'CARD': 70, 'CASH': 30})
        return weighted(self.rng, {'CASH': 40, 'BANK_TRANSFER': 35, 'EWALLET': 15, 'CARD': 10})

    # ---------------------------------------------------------------- scripted bookings
    def when(self, day, slot):
        """A slot before the replayed window collapses into the opening slot."""
        return (self.first - timedelta(days=6), 'S0') if day < self.first else (day, slot)

    def scripted(self):
        """The fixed scenarios; a shorter replay window keeps only those whose dates fit in it."""
        t = self.today
        c1, c2, c3 = COMPANIES
        # Corporate group in house at the take: four DOUBLE rooms, company debt transferred at F.
        if t - timedelta(days=2) >= self.first:
            contact = self.people.company_contact(c1, gender='female', name='Đỗ Thanh Hà')
            rooms = [r for r in self.rooms if r.kind == 'DOUBLE' and r.code != OUT_OF_ORDER][:4]
            team = [contact] + [self.people.company_contact(c1, gender=g) for g in ('male', 'male', 'female')]
            self.add(Booking('', 'DIRECT', contact, t - timedelta(days=2), 4, [Line(r, [p]) for r, p in zip(rooms, team)],
                             self.when(t - timedelta(days=9), 'S1'), purpose='business', company=c1, settle='RECEIVABLE',
                             note='Đoàn công tác Công ty Sơn Trà Xanh, thanh toán công nợ công ty'))
        # A tour operator's group in the history, invoiced to the company.
        if t - timedelta(days=9) >= self.first:
            guide = self.people.company_contact(c2, gender='male')
            rooms = [self.pick_room('DOUBLE', t - timedelta(days=9), 2), self.pick_room('SUITE', t - timedelta(days=9), 2)]
            lines = [Line(rooms[0], self.party('DOUBLE', None)), Line(rooms[1], self.party('SUITE', None))]
            self.add(Booking('', 'DIRECT', guide, t - timedelta(days=9), 2, lines, self.when(t - timedelta(days=16), 'S0'),
                             purpose='tour_group', company=c2, deposit=True, settle='BANK_TRANSFER', pwa_group=True,
                             note='Đoàn khách của Lữ hành Ngân Hà, xuất hoá đơn công ty'))
        # Two engineers on a business trip, invoiced to their company.
        if t - timedelta(days=6) >= self.first:
            engineers = [self.people.company_contact(c3, gender='male') for _ in range(2)]
            singles = [self.pick_room('SINGLE', t - timedelta(days=6), 3)]
            singles.append(self.pick_room('SINGLE', t - timedelta(days=6), 3, singles))
            self.add(Booking('', 'ZALO', engineers[0], t - timedelta(days=6), 3,
                             [Line(r, [p]) for r, p in zip(singles, engineers)], self.when(t - timedelta(days=8), 'S1'),
                             purpose='business', company=c3, settle='BANK_TRANSFER', note='Xuất hoá đơn công ty'))
        # Bùi Gia Huy never arrives; the job marks the no-show after the business day closes.
        if t - timedelta(days=2) >= self.first:
            huy = self.people.vietnamese(gender='male', name='Bùi Gia Huy', ages=(30, 40))
            room = self.pick_room('DOUBLE', t - timedelta(days=2), 2)
            self.add(Booking('', 'DIRECT', huy, t - timedelta(days=2), 2, [Line(room, [huy])],
                             self.when(t - timedelta(days=5), 'S1'), outcome='no_show', deposit=True))
        # Hoàng Minh Khôi cancels late; the deposit is kept as the cancellation fee.
        if t - timedelta(days=6) >= self.first:
            khoi = self.people.vietnamese(gender='male', name='Hoàng Minh Khôi', ages=(26, 35))
            room = self.pick_room('SUITE', t - timedelta(days=5), 2)
            self.add(Booking('', 'ZALO', khoi, t - timedelta(days=5), 2, [Line(room, [khoi])],
                             self.when(t - timedelta(days=9), 'S2'), outcome='cancel_fee', deposit=True,
                             cancel=(t - timedelta(days=6), 'S2')))

    def free_cancellations(self, count=3):
        candidates = [b for b in self.bookings if b.outcome == 'stay' and b.source in ('DIRECT', 'WEBSITE', 'BOOKING_COM')
                      and not b.company and b.created[0] + timedelta(days=2) < b.arrival and not b.walk_in]
        for booking in self.rng.sample(candidates, min(count, len(candidates))):
            booking.outcome = 'cancel_free'
            day = booking.created[0] + timedelta(days=self.rng.randint(1, (booking.arrival - booking.created[0]).days - 1))
            if day >= self.today:
                day = self.today - timedelta(days=1)
            booking.cancel = (max(day, self.first), 'S2')
            if slot_key(*booking.cancel) <= slot_key(*booking.created):
                booking.outcome = 'stay'
                booking.cancel = None

    # ---------------------------------------------------------------- in-stay activity
    def activity(self):
        for booking in self.bookings:
            if booking.outcome != 'stay':
                continue
            for index, line in enumerate(booking.lines):
                for offset in range(booking.nights):
                    day = booking.arrival + timedelta(days=offset)
                    if day >= self.today:
                        break
                    slot = 'S3' if booking.late and offset == 0 else self.rng.choice(['S2', 'S3'])
                    if offset == 0 and booking.late:
                        continue
                    roll = self.rng.random()
                    foreign = line.people[0].nationality != 'VN'
                    # About ten guest service cases a day (requests and orders), so DiFlow has enough finished cases.
                    if roll < 0.38:
                        pool = GUEST_REQUESTS_EN if foreign else GUEST_REQUESTS
                        booking.extras.append(Extra(day, slot, 'request', index, self.rng.choice(pool)))
                    elif roll < 0.58:
                        settle = 'CASH' if self.rng.random() < 0.3 else 'ROOM'
                        booking.extras.append(Extra(day, slot, 'order', index, (settle, self.rng.choice(BASKETS))))
                    elif roll < 0.62:
                        booking.extras.append(Extra(day, 'S2', 'laundry', index, (self.rng.choice([2, 3, 4]),)))
            if booking.departure < self.today and self.rng.random() < 0.08:
                booking.extras.append(Extra(booking.departure, 'S1', 'airport', 0, ()))

    def handoffs(self):
        """A few requests nobody claims in time and a few handed back; some guests ask to check out from their phone."""
        requests = [e for b in self.bookings for e in b.extras if e.kind == 'request']
        late = {}
        for extra in (e for e in requests if e.slot == 'S3'):
            late.setdefault(extra.day, extra)
        for extra in self.rng.sample(sorted(late.values(), key=lambda e: e.day), min(3, len(late))):
            extra.escalate = True
        afternoon = {}
        for extra in (e for e in requests if e.slot == 'S2'):
            afternoon.setdefault(extra.day, extra)
        for extra in self.rng.sample(sorted(afternoon.values(), key=lambda e: e.day), min(3, len(afternoon))):
            extra.release = True
        for booking in self.bookings:
            booking.guest_checkout = (booking.outcome == 'stay' and len(booking.lines) == 1 and not booking.company
                                      and self.first < booking.departure < self.today and self.rng.random() < 0.3)

    def waves(self):
        """Departures split over two morning waves; one of the business date's, whose room is not sold again that night,
        has an approved late check-out (OPERA and Mews record it as a late departure time on the stay)."""
        stays = [b for b in self.bookings if b.outcome == 'stay']
        for booking in stays:
            booking.wave = 0 if self.rng.random() < 0.45 else 1
        late = [b for b in stays if b.departure == self.today and len(b.lines) == 1 and not b.company
                and self.calendar.free(b.lines[0].room, self.today, 1)]
        if late:
            self.rng.choice(late).wave = 2

    def build(self):
        self.scripted()
        for offset in range((self.today - self.first).days + 8):
            night = self.first + timedelta(days=offset)
            goal = self.target(night) * self.calendar.sellable(night)
            for _ in range(60):
                if self.calendar.sold(night) >= goal:
                    break
                booking = self.regular(night)
                if booking and booking.departure <= self.today and booking.booker.nationality == 'VN':
                    self.past_bookers.append(booking.booker)
        self.free_cancellations()
        # Two of today's arrivals declared their party online, so the take shows groups waiting at the desk.
        arriving = [b for b in self.bookings if b.arrival == self.today and b.outcome == 'stay' and not b.company]
        for booking in arriving[:2]:
            booking.pwa_group = True
        self.activity()
        self.handoffs()
        self.waves()
        days = [self.first + timedelta(days=i) for i in range((self.today - self.first).days)]
        return Plan(self.today, self.first, days, self.rooms, self.bookings, self.out_of_order)


def build(today, history_days=14, seed=None):
    return Planner(today, history_days, seed).build()
