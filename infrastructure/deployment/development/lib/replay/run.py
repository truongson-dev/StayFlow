"""Plays a plan through the real API, one slot per backend restart on the development clock offset.

Every record is created by the endpoint a person would use: receptionists book, check in and check out; housekeepers
claim tasks and upload evidence; guests send requests and ask to check out from their check-in credential; the
accountant, storekeeper, manager and owner do their own parts; the Agency and Admin answer Support tickets. A task is
claimed a minute or two after it appears and the clock then moves on while the work is done, so a quick task closes
after 10-16 minutes and a cleaning or repair after 30-40. Departures leave in two morning waves; two housekeepers share
the inspections and clean their rooms one after another, and a third works the evening. The business date plays the
same day up to the replay's end (wall time, or 09:00 when replaying an earlier date): what is due by then has happened,
the rest is still ahead, and the work under way at the end is left open. At the end the second hotel (An Nhiên
Riverside, external PMS) gets a small live day of its own: registered stays, two tasks and its team's chat. The runner
fails fast: a refused call stops the replay, since a half-played stay would leave an inconsistent hotel. Codes, tokens
and passwords are never printed.
"""
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, time as clock, timedelta
import json
from pathlib import Path
import random
import time
import uuid

from .client import ANNHIEN, ANNHIEN_LOGINS, HOTEL, LOGINS, Actor, ApiError, Http, Mail, idempotency
from .people import COMPANIES
from .plan import (ANNHIEN_ARRIVAL, ANNHIEN_MEMBERS, ANNHIEN_MESSAGES, ANNHIEN_REQUEST, ANNHIEN_STAYS, ANNHIEN_TASK,
                   ANNOUNCEMENTS, BANK_EXPENSES, CASH_ENTRIES, CHANNELS as CHAT_CHANNELS, INTERNAL_TASKS, LONG_TASKS,
                   GUEST_REQUESTS, GUEST_REQUESTS_EN, OPENING_RECEIVABLES, OUT_OF_ORDER, REPAIR_DEPOSIT, ROOM_TYPES,
                   SUPPORT, WAVES, ZONE, at, build)

ASSETS = Path(__file__).resolve().parent / 'assets'
STARTUP_SECONDS = 35
CHECK_IN_HOUR, CHECK_OUT_HOUR = 14, 12
BOOKING = f'/api/booking/accommodations/{HOTEL}'
BILLING = f'/api/billing/accommodations/{HOTEL}/bookings'
FINANCE = f'/api/finance/accommodations/{HOTEL}'
INVENTORY = f'/api/inventory/accommodations/{HOTEL}'
TASKS = f'/api/task/accommodations/{HOTEL}/tasks'
EINVOICE = f'/api/einvoice/accommodations/{HOTEL}/invoices'
CHANNELS = f'/api/communication/accommodations/{HOTEL}/channels'
SUPPORT_HOTEL = f'/api/support/accommodations/{HOTEL}/tickets'
SUPPORT_AGENCY = '/api/support/agency-tickets'
KINDS = {'owner': 'OWNER', 'agency': 'AGENCY', 'admin': 'ADMIN'}
OTA_SOURCE = {'BOOKING_COM': 'booking_com', 'AGODA': 'agoda'}
BANKS = ['VCB', 'BIDV', 'ACB', 'TCB', 'MB', 'VPB']
# Each task closes with a photo of what it was about.
EVIDENCE = {
    'clean': ['room-bed-1.jpg', 'room-bed-2.jpg', 'room-bed-3.jpg', 'room-bed-4.jpg', 'room-bed-5.jpg',
              'room-bed-6.jpg', 'room-twin.jpg'],
    'inspect': ['bathroom-1.jpg', 'minibar.jpg', 'room-twin.jpg'],
    'towels': ['towels.jpg'],
    'towel-rack': ['towel-rack.jpg'],
    'water': ['bottled-water.jpg'],
    'minibar': ['minibar.jpg'],
    'toothbrush': ['toothbrush.jpg'],
    'aircon': ['air-conditioner.jpg'],
    'aircon-outdoor': ['air-conditioner-outdoor.jpg'],
    'shower': ['shower.jpg'],
    'corridor': ['corridor.jpg'],
    'iron': ['iron.jpg'],
    'tea': ['tea.jpg'],
    'light': ['light-bulb.jpg'],
    'curtains': ['curtains.jpg'],
    'lobby': ['lobby.jpg'],
    'wifi': ['wifi-router.jpg'],
}
# Two housekeepers work the morning and the third the evening, in turn; the business date's evening is housekeeper3.
HOUSEKEEPERS = ('housekeeper1', 'housekeeper2', 'housekeeper3')
CALLED = {'housekeeper1': 'chị Lan', 'housekeeper2': 'anh Lực', 'housekeeper3': 'chị Hoa'}
CLEANED = 'Đã dọn phòng, thay ga gối và khăn, bổ sung đồ dùng.'
# The morning housekeepers leave at 15:30, the evening one starts at 14:00.
MORNING_ENDS, EVENING_STARTS = clock(15, 30), clock(14, 0)
# A delivered order is photographed as what it was; mixed baskets as the minibar tray.
ORDER_EVIDENCE = {'dev-item-a-water': 'water', 'dev-item-a-toothbrush': 'toothbrush'}
STAFF_REPLIES = ['Dạ em nhận rồi ạ, em lên ngay.', 'Dạ vâng, khoảng 10 phút nữa em mang lên ạ.', 'Em đang lên phòng ạ.']
GUEST_THANKS = ['Cảm ơn bạn nhiều nhé!', 'Ok bạn, mình chờ nhé.', 'Cảm ơn em.']
HANDBACK_REASON = 'Em đang dọn dở phòng khách trả, nhờ {0} ca chiều nhận giúp ạ.'
# Prices before VAT, as on the seed catalog.
MINIBAR = [('Minibar: bia Sài Gòn', 37500, 'lon bia'), ('Minibar: nước suối', 12500, 'chai nước suối'),
           ('Minibar: mì ly', 25000, 'ly mì'), ('Minibar: bia Heineken', 50000, 'lon bia Heineken'),
           ('Minibar: Coca-Cola', 25000, 'lon Coca-Cola')]
# The notes the cash-shift close accepts (finance CashShift.ALLOWED), down to the 500 and 200 đ notes that the
# hundreds left by 8% VAT need, so every drawer closes to the dong (R5-08).
DENOMINATIONS = (500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200)
SHORT_DAY = 4                       # days before the business date: the one drawer that comes up 10.000 đ short
# Payment terms of the corporate stay contract, in days after departure.
COMPANY_TERMS = 30


def room_counts(leaving, coming):
    """The morning desk's counts in words; a desk says there are none rather than writing 0."""
    return (f'{leaving} phòng trả' if leaving else 'không có phòng trả',
            f'{coming} phòng khách đến' if coming else 'không có khách đến')


class EndOfDay(Exception):
    """The business date has reached the replay's end; what comes later has not happened yet."""


def say(message):
    print(message, flush=True)


def iso(moment):
    return moment.isoformat(timespec='seconds')


def dong(amount):
    return f'{amount:,}'.replace(',', '.') + 'đ'


def fewest(amount, notes):
    """The fewest notes that make `amount` exactly, or None."""
    if amount % 100:
        return None
    best = [()] + [None] * (amount // 100)
    for value in range(1, len(best)):
        for note in notes:
            before = value - note // 100
            if before >= 0 and best[before] is not None and (best[value] is None or len(best[before]) + 1 < len(best[value])):
                best[value] = best[before] + (note,)
    return None if best[-1] is None else Counter(best[-1])


def count_drawer(amount, large_share, denominations=DENOMINATIONS):
    """A drawer of `amount`: some 500.000 notes, larger notes greedily and the fewest small ones for the rest.

    Returns the counted notes and what no note can make (0 when the count is exact).
    """
    big = sorted((d for d in denominations if d >= 10000), reverse=True)
    small = sorted((d for d in denominations if d < 10000), reverse=True)
    counted = Counter()
    counted[big[0]] = int(amount * large_share) // big[0]
    rest = amount - counted[big[0]] * big[0]
    for value in big[1:]:
        counted[value], rest = divmod(rest, value)
    # Breaking one or two 10.000 notes lets small notes make an awkward rest.
    for borrow in range(min(2, counted[10000]) + 1):
        fit = fewest(rest + borrow * 10000, small)
        if fit is not None:
            counted[10000] -= borrow
            counted.update(fit)
            rest = 0
            break
    else:
        for value in small:
            counted[value], rest = divmod(rest, value)
    return {str(value): count for value, count in sorted(counted.items(), reverse=True) if count}, rest


@dataclass
class Job:
    """A task someone will claim, work on and close with a photo."""
    task_id: str
    holder: str                 # LOGINS key of who does the work
    evidence: str
    note: str
    long: bool
    created: datetime           # app time
    claim_at: float             # monotonic
    cash: bool = None
    chat: str = None            # the guest's token, for a reply in the request's chat
    handback: str = None        # who takes it first and hands it back
    assigner: str = None        # nobody claims it; this receptionist assigns it after the escalation


class Replay:
    def __init__(self, plan, backend, mail, travel, state_dir, log=None):
        self.plan = plan
        self.http = Http(backend)
        self.mail = Mail(mail)
        self.travel_to = travel
        self.state_dir = Path(state_dir)
        self.log = log or say
        self.rng = random.Random(int(plan.today.strftime('%Y%m%d')) + 1)
        self.offset = timedelta(0)
        self.actors = {}
        self.booked = {}            # plan key -> {'id', 'rooms': [booking room id], 'group': code}
        self.tokens = {}            # (plan key, line index) -> guest access token
        self.invoice_no = 0
        self.waiting = []           # jobs not claimed yet
        self.held = []              # jobs claimed and in progress
        self.channels = {}          # channel name -> id
        self.joined = set()
        self.tickets = {}           # plan ticket key -> (route, id)
        self.repair_task = None
        self.until = None           # the business date's end: None while replaying earlier days
        self.cash_open = None       # the business date's cash shift: None (not opened), True, or False once closed
        self.load = Counter()       # tasks given to each housekeeper on the current day
        self.extras = {}
        for booking in plan.bookings:
            for extra in booking.extras:
                self.extras.setdefault((extra.day, extra.slot), []).append((booking, extra))

    # ------------------------------------------------------------------ time
    def now(self):
        return datetime.now(ZONE) + self.offset

    def travel(self, target):
        """Restart the backend so its clock reads `target` once it is up; None returns it to wall time."""
        if target is not None and self.until is not None and target > self.until():
            raise EndOfDay()
        if target is None:
            self.offset = timedelta(0)
            self.travel_to(None)
        else:
            ready = datetime.now(ZONE) + timedelta(seconds=STARTUP_SECONDS)
            seconds = int((ready - target).total_seconds())
            if seconds <= 0:
                raise RuntimeError(f'Slot {target} is not in the past.')
            self.offset = -timedelta(seconds=seconds)
            self.travel_to(f'-PT{seconds}S')
        deadline = time.monotonic() + 240
        while time.monotonic() < deadline:
            try:
                self.http.call('GET', '/api/authentication/me')
            except ApiError as error:
                if error.status == 401:
                    break
            except OSError:
                pass
            time.sleep(2)
        else:
            raise RuntimeError('The backend did not become healthy after the restart.')
        self.actors = {}

    def jitter(self, day, slot):
        minutes = {'S0': (0, 20), 'S1': (-15, 15), 'S2': (5, 25), 'S3': (-20, 20)}[slot]
        return at(day, slot) + timedelta(minutes=self.rng.randint(*minutes))

    def days_before(self, day):
        return (self.plan.today - day).days

    # ------------------------------------------------------------------ people at work
    def actor(self, name, hours=8):
        if name not in self.actors:
            self.actors[name] = Actor(self.http, self.mail, LOGINS[name], KINDS.get(name, 'STAFF'), hours).sign_in()
            self.join(name)
        return self.actors[name]

    def roster(self, day):
        odd = day.toordinal() % 2
        evening = HOUSEKEEPERS[(2 - self.days_before(day)) % 3]
        morning = [name for name in HOUSEKEEPERS if name != evening]
        return {
            'morning': 'desk1' if odd else 'desk2',
            'evening': 'desk2' if odd else 'desk1',
            'housekeepers': morning,
            'night_housekeeper': evening,
        }

    def on_duty(self, crew):
        """Housekeepers at work now: the morning pair until 15:30, the evening one from 14:00."""
        hour = self.now().time()
        names = crew['housekeepers'] if hour < MORNING_ENDS else []
        return names + ([crew['night_housekeeper']] if hour >= EVENING_STARTS or not names else [])

    def next_housekeeper(self, names):
        """The housekeeper with the least work so far today."""
        fewest = min(self.load[name] for name in names)
        name = self.rng.choice([n for n in names if self.load[n] == fewest])
        self.load[name] += 1
        return name

    def evidence(self, kind):
        name = self.rng.choice(EVIDENCE[kind])
        return name, (ASSETS / name).read_bytes()

    # ------------------------------------------------------------------ tasks
    def queue(self, task_id, holder, evidence, note, long, **options):
        self.waiting.append(Job(task_id, holder, evidence, note, long, self.now(),
                                time.monotonic() + self.rng.uniform(45, 110), **options))

    def claim_due(self):
        """Staff pick up what is waiting a minute or two after it appears, in that order."""
        while True:
            due = [job for job in self.waiting if not job.assigner]
            if not due:
                return
            job = min(due, key=lambda j: j.claim_at)
            time.sleep(max(0.0, job.claim_at - time.monotonic()))
            path = f'{TASKS}/{job.task_id}'
            if job.handback:
                first = self.actor(job.handback)
                first.post(f'{path}/claim')
                time.sleep(self.rng.uniform(20, 45))
                first.call('POST', f'{path}/release', query={'reason': HANDBACK_REASON.format(CALLED[job.holder])})
                self.log(f'{job.handback} handed a task back to the pool')
                job.handback, job.claim_at = None, time.monotonic() + self.rng.uniform(40, 80)
                continue
            staff = self.actor(job.holder)
            staff.post(f'{path}/claim')
            if job.chat:
                self.chat(staff, job.task_id, job.chat)
            self.waiting.remove(job)
            self.held.append(job)

    def assign(self, job):
        """The request escalated to reception; the receptionist on duty hands it to a housekeeper."""
        desk = self.actor(job.assigner)
        deadline = time.monotonic() + 120
        while desk.get(f'{TASKS}/{job.task_id}')['status'].upper() != 'ESCALATED_TO_RECEPTION':
            if time.monotonic() > deadline:
                raise RuntimeError('The request did not escalate to reception.')
            time.sleep(3)
        time.sleep(self.rng.uniform(20, 50))
        desk.post(f'{TASKS}/{job.task_id}/assign', {'staffId': self.actor(job.holder).id})
        self.waiting.remove(job)
        job.long = True                  # assigned late, so it closes with the long tasks
        self.held.append(job)
        self.log(f'Reception assigned an escalated request to {job.holder}')

    def complete(self, jobs):
        for job in sorted(jobs, key=lambda j: j.created):
            name, data = self.evidence(job.evidence)
            staff = self.actor(job.holder)
            staff.upload(f'{TASKS}/{job.task_id}/attachments', {'purpose': 'evidence'}, name, data)
            staff.call('POST', f'{TASKS}/{job.task_id}/complete', query={'note': job.note, 'cashCollected': job.cash})
            self.held.remove(job)
            time.sleep(self.rng.uniform(2, 8))

    def work(self):
        """Claims what is waiting, then moves the clock on: quick tasks close after 10-16 minutes, long ones after 30-40."""
        self.claim_due()
        late = [job for job in self.waiting if job.assigner]
        if late or any(not job.long for job in self.held):
            if late:
                target = max(job.created for job in late) + timedelta(seconds=self.rng.randint(640, 700))
            else:
                target = min(job.created for job in self.held) + timedelta(minutes=self.rng.uniform(12, 16))
            self.travel(max(target, self.now() + timedelta(minutes=2)))
            for job in late:
                self.assign(job)
            self.complete([job for job in self.held if not job.long])
        if self.held:
            target = min(job.created for job in self.held) + timedelta(minutes=self.rng.uniform(32, 40))
            self.travel(max(target, self.now() + timedelta(minutes=5)))
            self.complete(list(self.held))

    def chat(self, staff, task_id, guest_token):
        channels = staff.get(CHANNELS, taskId=task_id)['items']
        if not channels:
            return
        path = f'{CHANNELS}/{channels[0]["id"]}/messages'
        staff.post(path, {'clientMessageId': str(uuid.uuid4()), 'body': self.rng.choice(STAFF_REPLIES)})
        self.http.call('POST', path, {'clientMessageId': str(uuid.uuid4()), 'body': self.rng.choice(GUEST_THANKS)},
                       token=guest_token)

    def broadcast(self, staff, **match):
        tasks = staff.get(TASKS, status='broadcasted', size=100)['items']
        return [t for t in tasks if all(t.get(k) == v for k, v in match.items())]

    # ------------------------------------------------------------------ hotel chat
    def open_channels(self):
        """The hotel's default channels exist from its creation; the manager opens only one that is missing."""
        manager = self.actor('manager')
        existing = {c['name']: c['id'] for c in manager.get(CHANNELS, limit=100)['items'] if not c.get('taskId')}
        opened = 0
        for name, description, order, _ in CHAT_CHANNELS:
            if name not in existing:
                body = {'name': name, 'description': description, 'sortOrder': order}
                existing[name] = manager.post(CHANNELS, body)['id']
                opened += 1
            self.channels[name] = existing[name]
        self.join('manager')
        self.log(f'{len(CHAT_CHANNELS)} hotel channels ready ({opened} opened by the manager)')

    def join(self, name):
        """Staff follow their channels the first time they sign in after the channels exist."""
        for channel, _, _, members in CHAT_CHANNELS:
            if name in members and channel in self.channels and (name, channel) not in self.joined:
                self.actors[name].post(f'{CHANNELS}/{self.channels[channel]}/membership/join')
                self.joined.add((name, channel))

    def post(self, channel, name, text):
        if channel in self.channels:
            self.actor(name).post(f'{CHANNELS}/{self.channels[channel]}/messages',
                                  {'clientMessageId': str(uuid.uuid4()), 'body': text})

    def announcements(self, day, slot):
        for before, when, channel, name, text in ANNOUNCEMENTS:
            if self.days_before(day) == before and when == slot:
                self.post(channel, name, text)

    # ------------------------------------------------------------------ the replay
    def run(self):
        try:
            for day, slot in self.plan.slots()[:-1]:
                self.travel(self.jitter(day, slot))
                self.log(f'{day} {slot} app time {self.now():%Y-%m-%d %H:%M}')
                getattr(self, 'slot_' + slot.lower())(day)
            self.business_date()
        finally:
            if self.offset:
                self.travel(None)
                self.log('The backend is back on wall time.')

    def slot_s0(self, day):
        self.retention(self.actor('owner'))
        self.open_channels()
        self.opening_receivables(self.actor('accountant'))
        self.receive_goods(self.actor('storekeeper'), day, [
            ('dev-supplier-a-1', 'FRONT', [('dev-item-a-water', 120, 6000), ('dev-item-a-beer', 48, 12500),
                                           ('dev-item-a-coke', 48, 9000), ('dev-item-a-tea', 48, 8500),
                                           ('dev-item-a-heineken', 24, 16000), ('dev-item-a-wine', 12, 120000)]),
            ('dev-supplier-a-2', 'FRONT', [('dev-item-a-noodle', 60, 8000), ('dev-item-a-peanuts', 24, 12000),
                                           ('dev-item-a-cookies', 24, 14000), ('dev-item-a-toothbrush', 24, 9000)]),
            ('dev-supplier-a-2', 'INTERNAL', [('dev-internal-a-towel', 40, 85000), ('dev-internal-a-shampoo', 200, 3500)])])
        self.create_bookings(day, 'S0', self.actor('desk1'))

    def slot_s1(self, day):
        crew = self.roster(day)
        desk = crew['morning']
        self.open_cash(day, self.actor(desk))
        for housekeeper in crew['housekeepers']:
            self.actor(housekeeper)
        rooms_out = sum(len(b.lines) for b in self.plan.bookings if b.outcome == 'stay' and b.departure == day)
        rooms_in = sum(len(b.lines) for b in self.plan.bookings if b.outcome == 'stay' and b.arrival == day)
        # Counted in rooms, as housekeeping inspects and cleans them (a booking may hold several); none is said in words.
        leaving, coming = room_counts(rooms_out, rooms_in)
        self.post('Lễ tân', desk, self.rng.choice([
            f'Chào cả nhà, hôm nay {leaving}, {coming}.' + (' Phòng nào khách trả em báo buồng phòng dọn ngay ạ.'
                                                          if rooms_out else ''),
            f'Ca sáng {day:%d/%m}: {leaving}, {coming}. Ai cần hỗ trợ cứ nhắn em.']))
        if day == self.plan.today - timedelta(days=1):
            self.await_no_show(self.actor(desk))
        if day == self.plan.today - timedelta(days=7):
            self.receive_goods(self.actor('storekeeper'), day, [
                ('dev-supplier-a-1', 'FRONT', [('dev-item-a-water', 96, 6000), ('dev-item-a-coke', 24, 9000)]),
                ('dev-supplier-a-2', 'FRONT', [('dev-item-a-noodle', 48, 8000)])])
        for booking, extra in self.extras.get((day, 'S1'), []):
            self.extra(booking, extra, crew)
        self.declare_groups(day)
        self.create_bookings(day, 'S1', self.actor(desk))
        self.support(day, 'S1')
        self.announcements(day, 'S1')
        self.departures(day, crew)

    def slot_s2(self, day):
        crew = self.roster(day)
        desk, housekeeper = crew['evening'], crew['night_housekeeper']
        self.actor(housekeeper)
        self.create_bookings(day, 'S2', self.actor(desk))
        self.cancellations(day, 'S2', self.actor(desk))
        if day == self.plan.out_of_order:
            self.out_of_order(desk, housekeeper)
        for booking in self.arrivals(day, late=False):
            self.check_in(booking, self.actor(desk))
        for booking, extra in self.extras.get((day, 'S2'), []):
            self.extra(booking, extra, crew)
        if self.rng.random() < 0.35:
            self.internal_task(desk, self.rng.choice(self.on_duty(crew)))
        self.support(day, 'S2')
        self.bank_expenses(day)
        self.work()
        if day == self.plan.out_of_order and self.repair_task:
            amount, note = REPAIR_DEPOSIT
            self.actor('accountant').post(f'{FINANCE}/cash-entries', {
                'direction': 'OUT', 'group': 'OTHER_OUT', 'amount': amount, 'method': 'BANK_TRANSFER', 'note': note,
                'taskId': self.repair_task}, headers=idempotency())
        self.hand_over_cash(self.actor(desk))
        if day < self.plan.today and (day.toordinal() % 2 or day in (self.plan.today - timedelta(days=1),
                                                                     self.plan.today - timedelta(days=8))):
            self.accounting(day, self.actor('accountant'))
        self.announcements(day, 'S2')

    def slot_s3(self, day):
        crew = self.roster(day)
        desk, housekeeper = crew['evening'], crew['night_housekeeper']
        self.actor(housekeeper)
        late = self.arrivals(day, late=True)
        for booking in late:
            self.check_in(booking, self.actor(desk))
        for booking, extra in self.extras.get((day, 'S3'), []):
            self.extra(booking, extra, crew)
        self.work()
        self.hand_over_cash(self.actor(desk))
        if self.rng.random() < 0.45:
            direction, group, amount, note = self.rng.choice(CASH_ENTRIES)
            self.actor(desk).post(f'{FINANCE}/cash-entries', {'direction': direction, 'group': group, 'amount': amount,
                                                              'method': 'CASH', 'note': note}, headers=idempotency())
            self.log(f'Cash book: {note}')
        short = self.close_cash(day, self.actor(desk))
        self.cash_open = False
        rooms = sorted(line.room.code for booking in late for line in booking.lines)
        arrived = f'đã nhận phòng {", ".join(rooms)} cho khách đến muộn' if rooms else 'không có khách đến muộn'
        self.post('Lễ tân', desk, f'Bàn giao ca tối {day:%d/%m}: {arrived}, '
                                  + ('khách sạn không dùng ca thu ngân; giao dịch đã ghi sổ.' if short is None else
                                     'quỹ thiếu 10.000đ, em đã ghi chú và báo chị Hương.' if short else
                                     'quỹ đã chốt khớp sổ.'))

    def business_date(self):
        """The business date plays its slots up to the end, then the end itself."""
        today = self.plan.today
        self.cash_open = None  # A prior day's closed shift is not today's drawer state.
        fixed = None if datetime.now(ZONE).date() == today else at(today, 'F')
        # A live take ends at wall time, a few minutes back so a restart never lands in the future.
        self.until = (lambda: fixed) if fixed else (lambda: datetime.now(ZONE) - timedelta(minutes=5))
        try:
            for slot in ('S1', 'S2', 'S3'):
                self.travel(max(self.jitter(today, slot), self.now() + timedelta(minutes=2)))
                self.log(f'{today} {slot} app time {self.now():%Y-%m-%d %H:%M}')
                getattr(self, 'slot_' + slot.lower())(today)
        except EndOfDay:
            self.log(f'{today}: the rest of the day is still ahead')
        self.until = None
        self.final(fixed)

    def final(self, fixed):
        """The replay's end: the desk on duty, the company debt, the accountant and the work still under way."""
        today = self.plan.today
        self.travel(None if fixed is None else max(fixed, self.now() + timedelta(minutes=2)))
        self.log(f'{today} end app time {self.now():%Y-%m-%d %H:%M}')
        crew = self.roster(today)
        desk = self.actor(crew['morning'] if self.now().time() < MORNING_ENDS else crew['evening'], hours=12)
        for name in self.on_duty(crew) + ['accountant']:
            self.actor(name, hours=12)
        if self.cash_open is None:
            self.open_cash(today, desk)
        self.declare_groups(today)
        self.create_bookings(today, 'S1', desk)
        self.company_debt(self.actor('manager'), self.actor('accountant'))
        self.accounting(today, self.actor('accountant'))
        self.ota_payouts(self.actor('accountant'))
        self.live_work(crew)
        self.annhien()
        self.save_credentials()
        self.log('Replay finished.')

    def live_work(self, crew):
        """Guest requests still under way at the end: two taken by the housekeepers on duty, one still offered."""
        names = self.on_duty(crew)
        for index, key in enumerate(self.rng.sample(sorted(self.tokens), min(3, len(self.tokens)))):
            booking = next(b for b in self.plan.bookings if b.key == key[0])
            foreign = booking.lines[key[1]].people[0].nationality != 'VN'
            category, content, evidence, done = self.rng.choice(GUEST_REQUESTS_EN if foreign else GUEST_REQUESTS)
            token = self.tokens[key]
            case = self.http.call('POST', f'/api/analytic/accommodations/{HOTEL}/guest-service-requests', token=token)
            task = self.http.call('POST', TASKS, {'category': category, 'content': content, **case}, token=token)
            if index < 2:
                self.queue(task['id'], names[index % len(names)], evidence, done, category in LONG_TASKS)
            self.log(f'Room {booking.lines[key[1]].room.code} asked: {content}')
        self.claim_due()
        self.log(f'{len(self.held)} tasks in progress at the end')

    def annhien(self):
        """The second hotel at the replay's end: its desk registers the in-house rooms and tomorrow's arrival from
        the external PMS, a guest asks for towels and the housekeeper takes it, the desk hands a repair to the pool, and
        the team talks in its default channels. Every step is the staff's own API call, like the first hotel's."""
        team = {role: Actor(self.http, self.mail, email, hours=12, hotel=ANNHIEN).sign_in()
                for role, email in ANNHIEN_LOGINS.items()}
        desk = team['desk']
        stays = f'/api/booking/accommodations/{ANNHIEN}/reservations'
        tasks = f'/api/task/accommodations/{ANNHIEN}/tasks'
        channels = f'/api/communication/accommodations/{ANNHIEN}/channels'
        today = self.now().date()
        tokens = {}
        for code, nights in ANNHIEN_STAYS:
            leaves = datetime.combine(today + timedelta(days=nights), clock(CHECK_OUT_HOUR), ZONE)
            stay = desk.post(stays, {'roomId': annhien_room(code), 'expiresAt': iso(leaves)})
            tokens[code] = stay['guestCredential']['accessToken']
        code, nights = ANNHIEN_ARRIVAL
        arrives = datetime.combine(today + timedelta(days=1), clock(CHECK_IN_HOUR), ZONE)
        leaves = datetime.combine(arrives.date() + timedelta(days=nights), clock(CHECK_OUT_HOUR), ZONE)
        desk.post(stays, {'roomId': annhien_room(code), 'startsAt': iso(arrives), 'expiresAt': iso(leaves)})
        code, category, content = ANNHIEN_REQUEST
        case = self.http.call('POST', f'/api/analytic/accommodations/{ANNHIEN}/guest-service-requests',
                              token=tokens[code])
        request = self.http.call('POST', tasks, {'category': category, 'content': content, **case}, token=tokens[code])
        team['housekeeper'].post(f'{tasks}/{request["id"]}/claim')
        category, content, code = ANNHIEN_TASK
        desk.post(tasks, {'category': category, 'content': content, 'roomId': annhien_room(code)})
        ids = {c['name']: c['id'] for c in team['manager'].get(channels, limit=100)['items'] if not c.get('taskId')}
        for channel, members in ANNHIEN_MEMBERS.items():
            for role in members:
                team[role].post(f'{channels}/{ids[channel]}/membership/join')
        for channel, role, text in ANNHIEN_MESSAGES:
            team[role].post(f'{channels}/{ids[channel]}/messages', {'clientMessageId': str(uuid.uuid4()), 'body': text})
        self.log(f'{ANNHIEN}: {len(ANNHIEN_STAYS)} rooms in house, 1 arrival tomorrow, 2 tasks, '
                 f'{len(ANNHIEN_MESSAGES)} channel messages')

    # ------------------------------------------------------------------ setup
    def retention(self, owner):
        key = 'guest.identity_retention'
        value = {'purgeAfterCheckoutHours': 336, 'unusedDeclarationDays': 7}
        base = f'/api/configuration/accommodations/{HOTEL}/business-policies'
        # Policy writes execute directly (no action OTP or challenge route since 0.1.11).
        try:
            owner.post(base, {'key': key, 'value': value})
        except ApiError as error:
            if error.status != 409:
                raise
            owner.call('PUT', f'{base}/{key}', {'value': value})
        self.log('Guest identity retention set to 336 hours')

    def receive_goods(self, store, day, receipts):
        for supplier, shelf, lines in receipts:
            document = store.post(f'{INVENTORY}/documents', {
                'type': 'IN', 'store': shelf, 'supplierId': supplier, 'documentDate': day.isoformat(),
                'payment': {'mode': 'LATER', 'dueDate': (day + timedelta(days=30)).isoformat()},
                'note': 'Nhập hàng theo đơn đặt tuần' if shelf == 'FRONT' else 'Nhập đồ dùng buồng phòng',
                'lines': [{'itemId': item, 'qty': qty, 'unitCost': cost} for item, qty, cost in lines]})
            store.post(f'{INVENTORY}/documents/{document["id"]}/post')
            self.log(f'Goods receipt {document["code"]} posted ({supplier}, {shelf})')

    # ------------------------------------------------------------------ bookings
    def booker(self, booking):
        person = booking.booker
        body = {'fullName': person.full_name, 'phone': person.phone}
        if person.email:
            body['email'] = person.email
        return body

    def note(self, booking):
        if booking.note:
            return booking.note
        if booking.source in OTA_SOURCE:
            return f'Mã đặt phòng {"Agoda" if booking.source == "AGODA" else "Booking.com"}: {self.rng.randrange(10**9, 10**10)}'
        return None

    def create_bookings(self, day, slot, desk):
        for booking in self.plan.bookings:
            if booking.created != (day, slot) or booking.key in self.booked:
                continue
            check_in = datetime.combine(booking.arrival, datetime.min.time(), ZONE).replace(hour=CHECK_IN_HOUR)
            check_out = datetime.combine(booking.departure, datetime.min.time(), ZONE).replace(hour=CHECK_OUT_HOUR)
            body = {'booker': self.booker(booking), 'checkIn': iso(check_in), 'checkOut': iso(check_out),
                    'source': booking.source, 'status': 'CONFIRMED',
                    'rooms': [{'roomId': line.room.id} for line in booking.lines]}
            note = self.note(booking)
            if note:
                body['note'] = note
            if booking.voucher:
                body['voucherCode'] = booking.voucher
            try:
                created = desk.post(f'{BOOKING}/bookings', body, headers=idempotency())
            except ApiError as error:
                if not booking.voucher or not (error.code or '').startswith('VOUCHER') and 'voucher' not in str(error).lower():
                    raise
                body.pop('voucherCode')
                created = desk.post(f'{BOOKING}/bookings', body, headers=idempotency())
            self.remember(booking, created)
            if booking.deposit:
                total = created['folio']['total']
                if booking.outcome == 'cancel_fee':
                    amount = 300000
                elif booking.outcome == 'no_show':
                    amount = self.first_night(desk, created['id'])
                else:
                    amount = max(200000, min(total, int(round(total * self.rng.uniform(0.3, 0.5), -5))))
                self.pay(desk, booking, amount, 'BANK_TRANSFER', 'Đặt cọc giữ phòng')
            self.log(f'Booked {created["code"]} {booking.source} for {booking.booker.full_name}, '
                     f'{booking.arrival:%d/%m} x{booking.nights}')

    def remember(self, booking, created):
        """Keeps the booking-room ids in plan line order; the API does not echo the request order."""
        by_room = {r['roomId']: r['id'] for r in created['rooms']}
        self.booked[booking.key] = {'id': created['id'], 'rooms': [by_room[line.room.id] for line in booking.lines]}

    def first_night(self, desk, booking_id):
        charges = desk.get(f'{BILLING}/{booking_id}/folio')['charges']
        room = next(c for c in charges if c['type'] == 'ROOM')
        return room['unitAmount']

    def pay(self, desk, booking, amount, method, note=None):
        body = {'amount': amount, 'method': method}
        if method == 'BANK_TRANSFER':
            body['reference'] = f'CK {self.rng.choice(BANKS)} {self.rng.randrange(100000, 999999)}'
        elif method == 'CARD':
            body['reference'] = f'POS {self.rng.choice(BANKS)} - mã GD {self.rng.randrange(100000, 999999)}'
        elif method == 'EWALLET':
            body['reference'] = f'MoMo {self.rng.randrange(10**9, 10**10)}'
        elif method == 'OTA_COLLECT':
            body['reference'] = f'{"Agoda" if booking.source == "AGODA" else "Booking.com"} thu hộ'
        if note:
            body['note'] = note
        return desk.post(f'{BILLING}/{self.booked[booking.key]["id"]}/payments', body, headers=idempotency())

    def cancellations(self, day, slot, desk):
        for booking in self.plan.bookings:
            if booking.cancel != (day, slot):
                continue
            body = {'reason': 'Khách báo huỷ do thay đổi lịch trình'}
            if booking.outcome == 'cancel_fee':
                body = {'reason': 'Khách huỷ sát ngày, khách sạn giữ tiền cọc'}
            desk.post(f'{BOOKING}/bookings/{self.booked[booking.key]["id"]}/cancel', body)
            self.log(f'Cancelled the booking of {booking.booker.full_name}')

    def await_no_show(self, desk):
        booking = next((b for b in self.plan.bookings if b.outcome == 'no_show'), None)
        if booking is None:
            return
        booking_id = self.booked[booking.key]['id']
        deadline = time.monotonic() + 240
        while desk.get(f'{BOOKING}/bookings/{booking_id}')['status'] != 'NO_SHOW':
            if time.monotonic() > deadline:
                raise RuntimeError('The no-show job did not mark the booking.')
            time.sleep(5)
        self.log(f'No-show recorded for {booking.booker.full_name}')

    # ------------------------------------------------------------------ arrivals
    def arrivals(self, day, late):
        return [b for b in self.plan.bookings
                if b.arrival == day and b.outcome == 'stay' and b.late == late]

    def walk_in(self, booking, desk):
        check_out = datetime.combine(booking.departure, datetime.min.time(), ZONE).replace(hour=CHECK_OUT_HOUR)
        created = desk.post(f'{BOOKING}/bookings/walk-in', {
            'booker': self.booker(booking), 'checkOut': iso(check_out),
            'rooms': [{'roomId': line.room.id} for line in booking.lines]})
        self.remember(booking, created)

    def typed(self, person, lead):
        body = {'fullName': person.full_name, 'dateOfBirth': person.date_of_birth.isoformat(), 'gender': person.gender,
                'nationality': person.nationality, 'address': person.address,
                'ageGroup': 'ADULT' if person.document_number else 'CHILD'}
        if person.document_number:
            body['documentNumber'] = person.document_number
        if lead:
            body.update(phone=person.phone, email=person.email)
        return body

    def check_in(self, booking, desk):
        if booking.walk_in:
            self.walk_in(booking, desk)
        state = self.booked[booking.key]
        declared = {}
        if state.get('group'):
            group = desk.get(f'/api/guest/accommodations/{HOTEL}/checkin-groups/{state["group"]}')
            declared = {p['person']['fullName']: p['id'] for p in group['group']['people']}
        for index, line in enumerate(booking.lines):
            if declared:
                body = {'people': [{'identityId': declared[p.full_name]} for p in line.people],
                        'checkinGroupCode': state['group']}
            else:
                body = {'people': [self.typed(p, i == 0) for i, p in enumerate(line.people)]}
            body['applyEarlySurcharge'] = True
            result = desk.post(f'{BOOKING}/bookings/{state["id"]}/rooms/{state["rooms"][index]}/check-in', body)
            self.tokens[(booking.key, index)] = result['guestCredential']['accessToken']
        if booking.settle == 'OTA_COLLECT':
            balance = desk.get(f'{BILLING}/{state["id"]}/folio')['balance']
            self.pay(desk, booking, balance, 'OTA_COLLECT', 'Tiền phòng do kênh OTA thu hộ')
        self.log(f'Checked in {booking.booker.full_name} ({", ".join(l.room.code for l in booking.lines)})'
                 + (' from the online declaration' if declared else ''))

    def declare_groups(self, day):
        """Guests who declared online submit their party on the morning of arrival."""
        for booking in self.plan.bookings:
            if booking.arrival != day or not booking.pwa_group or booking.outcome != 'stay' or booking.walk_in \
                    or self.booked[booking.key].get('group'):
                continue
            people = [p for line in booking.lines for p in line.people]
            lead = people[0]

            def person(p, relation=None):
                body = {'fullName': p.full_name, 'dateOfBirth': p.date_of_birth.isoformat(), 'gender': p.gender,
                        'nationality': p.nationality, 'address': p.address}
                if p.document_number:
                    body['documentNumber'] = p.document_number
                if p.phone:
                    body['phone'] = p.phone
                if p.email:
                    body['email'] = p.email
                if relation:
                    body['relation'] = relation
                return body

            def relation(p):
                if not p.document_number:
                    return 'Con'
                if booking.company:
                    return 'Đồng nghiệp'
                if p.gender != lead.gender:
                    return 'Vợ' if p.gender == 'female' else 'Chồng'
                return 'Bạn'

            group = self.http.call('POST', f'/api/guest/public/accommodations/{HOTEL}/checkin-groups', {
                'checkInDate': booking.arrival.isoformat(), 'checkOutDate': booking.departure.isoformat(),
                'purpose': booking.purpose, 'otaSource': OTA_SOURCE.get(booking.source, 'not_online'),
                'representative': person(lead), 'members': [person(p, relation(p)) for p in people[1:]]})
            self.booked[booking.key]['group'] = group['code']
            self.log(f'{lead.full_name} declared the party online ({len(people)} people)')

    # ------------------------------------------------------------------ in-stay activity
    def extra(self, booking, extra, crew):
        state = self.booked[booking.key]
        token = self.tokens.get((booking.key, extra.line))
        desk = crew['morning'] if extra.slot == 'S1' else crew['evening']
        housekeeper = self.next_housekeeper(self.on_duty(crew)) if extra.kind in ('request', 'order') else None
        room = booking.lines[extra.line].room.code
        if extra.kind == 'request':
            category, content, evidence, done = extra.detail
            case = self.http.call('POST', f'/api/analytic/accommodations/{HOTEL}/guest-service-requests', token=token)
            task = self.http.call('POST', TASKS, {'category': category, 'content': content, **case}, token=token)
            if extra.release:
                housekeeper = crew['night_housekeeper']
            self.queue(task['id'], housekeeper, evidence, done, category in LONG_TASKS,
                       chat=token if self.rng.random() < 0.6 and not extra.escalate else None,
                       handback=crew['housekeepers'][0] if extra.release else None,
                       assigner=desk if extra.escalate else None)
            self.log(f'Room {room} asked: {content}')
        elif extra.kind == 'order':
            settlement, items = extra.detail
            case = self.http.call('POST', f'/api/analytic/accommodations/{HOTEL}/guest-service-requests', token=token)
            order = self.http.call('POST', f'{INVENTORY}/guest/orders', {
                'settlement': settlement, 'items': [{'itemId': i, 'qty': q} for i, q in items], **case},
                token=token, headers=idempotency())
            only = {i for i, _ in items}
            evidence = ORDER_EVIDENCE.get(only.pop() if len(only) == 1 else None, 'minibar')
            self.queue(order['taskId'], housekeeper, evidence, 'Đã giao đồ lên phòng, khách đã nhận.', False,
                       cash=True if settlement == 'CASH' else None)
            self.log(f'Room {room} ordered {order["code"]} ({settlement})')
        elif extra.kind == 'laundry':
            kilos, = extra.detail
            self.actor(desk).post(f'{INVENTORY}/service-orders', {
                'type': 'LAUNDRY', 'bookingId': state['id'], 'serveNow': True,
                'items': [{'itemId': 'dev-item-a-laundry', 'qty': kilos}], 'note': f'Giặt ủi {kilos}kg, trả trong ngày'},
                headers=idempotency())
            self.log(f'Laundry {kilos} kg for {booking.booker.full_name}')
        elif extra.kind == 'airport':
            self.actor(desk).post(f'{INVENTORY}/service-orders', {
                'type': 'TRANSPORT', 'bookingId': state['id'], 'serveNow': True,
                'items': [{'itemId': 'dev-item-a-airport', 'qty': 1}], 'note': 'Xe tiễn sân bay Đà Nẵng'},
                headers=idempotency())
            self.log(f'Airport transfer for {booking.booker.full_name}')

    def hand_over_cash(self, desk):
        for pending in desk.get(f'{INVENTORY}/service-orders/guest-cash'):
            desk.post(f'{INVENTORY}/service-orders/{pending["orderId"]}/cash-received')

    def internal_task(self, desk, housekeeper):
        category, content, code, evidence, done = self.rng.choice(INTERNAL_TASKS)
        body = {'category': category, 'content': content}
        if code:
            body['roomId'] = next(r.id for r in self.plan.rooms if r.code == code)
        task = self.actor(desk).post(TASKS, body)
        self.queue(task['id'], housekeeper, evidence, done, category in LONG_TASKS)
        self.log(f'Internal task: {content}')

    def out_of_order(self, desk, housekeeper):
        manager = self.actor('manager')
        room = next(r for r in self.plan.rooms if r.code == OUT_OF_ORDER)
        path = f'/api/property/accommodations/{HOTEL}/rooms/{room.id}'
        current = manager.get(path)
        manager.post(path + '/operational-status', {'statusId': 'dev-room-status-a-maintenance',
                     'expectedUpdatedAt': current['updatedAt'],
                     'reason': 'Điều hoà không lạnh, chảy nước; ngừng bán phòng chờ sửa chữa.'})
        task = self.actor(desk).post(TASKS, {'category': 'maintenance', 'roomId': room.id,
                                             'content': f'Phòng {room.code}: điều hoà không lạnh, chảy nước. Khoá phòng chờ thợ.'})
        self.repair_task = task['id']
        self.queue(task['id'], housekeeper, 'aircon-outdoor', 'Đã báo thợ: hỏng máy nén, chờ linh kiện 5-7 ngày', False)
        self.log(f'Room {room.code} taken out of order')

    # ------------------------------------------------------------------ departures
    def departures(self, day, crew):
        """Guests leave in waves through the morning. The morning housekeepers share the inspections, then each cleans
        the rooms given to them one after another and tells the desk when they are ready."""
        desk = crew['morning']
        housekeepers = crew['housekeepers']
        self.load = Counter()
        leaving = [b for b in self.plan.bookings if b.outcome == 'stay' and b.departure == day]
        for wave in sorted({b.wave for b in leaving}):
            group = [b for b in leaving if b.wave == wave]
            start, spread = WAVES[wave]
            target = datetime.combine(day, start, ZONE) + timedelta(minutes=self.rng.randint(0, spread))
            self.travel(max(target, self.now() + timedelta(minutes=2)))
            self.log(f'{day} departures app time {self.now():%H:%M}: {len(group)} bookings')
            # Some guests ask from their phone first; inspections run while they wait at the desk.
            for booking in group:
                token = self.tokens.get((booking.key, 0))
                if booking.guest_checkout and token:
                    self.http.call('POST', '/api/booking/guest/checkout-request', token=token)
                    self.log(f'{booking.booker.full_name} asked to check out from the guest page')
            if any(b.guest_checkout for b in group):
                time.sleep(self.rng.uniform(30, 60))
            for booking in group:
                self.start_checkout(booking, desk, housekeepers)
            self.work()
            rooms = []
            for booking in group:
                rooms += self.finish_checkout(booking, desk, housekeepers[0], late=wave == 2)
            self.clean(rooms, housekeepers)

    def clean(self, rooms, housekeepers):
        """Each housekeeper takes their rooms as soon as they are offered (an offer left longer escalates to the desk),
        cleans them one after another, then tells the desk which are ready."""
        given = {name: [] for name in housekeepers}
        for task_id, code in rooms:
            given[self.next_housekeeper(housekeepers)].append((task_id, code))
        for name, tasks in given.items():
            for task_id, _ in tasks:
                self.queue(task_id, name, 'clean', CLEANED, True)
        self.claim_due()
        jobs = {job.task_id: job for job in self.held}
        for round in range(max((len(v) for v in given.values()), default=0)):
            self.travel(self.now() + timedelta(minutes=self.rng.uniform(30, 40)))
            self.complete([jobs[tasks[round][0]] for tasks in given.values() if round < len(tasks)])
        for name, tasks in given.items():
            if tasks:
                self.post('Buồng phòng', name, f'Đã dọn xong phòng {", ".join(sorted(c for _, c in tasks))}, '
                                               'lễ tân xếp khách được rồi ạ.')

    def start_checkout(self, booking, desk, housekeepers):
        state = self.booked[booking.key]
        # Reception sends every room to inspection: checkout creates no inspection task until it chooses to.
        started = self.actor(desk).post(f'{BOOKING}/bookings/{state["id"]}/checkout/inspection-requested')
        state['minibar'] = None
        note = 'Phòng ổn, minibar đủ, không có hư hỏng.'
        if booking.minibar:
            description, price, unit = self.rng.choice(MINIBAR)
            quantity = self.rng.choice([1, 2])
            state['minibar'] = {'description': description, 'quantity': quantity, 'unitAmount': price}
            note = f'Khách dùng {quantity} {unit} trong minibar, phòng không có hư hỏng.'
        for task_id in started['checkout']['inspectionTaskIds']:
            self.queue(task_id, self.next_housekeeper(housekeepers), 'inspect', note, False)

    def finish_checkout(self, booking, desk, housekeeper, late=False):
        """Settles and closes the stay; returns the cleaning tasks of its rooms as (task id, room code)."""
        state = self.booked[booking.key]
        base = f'{BOOKING}/bookings/{state["id"]}/checkout'
        staff = self.actor(desk)
        body = {'lines': [state['minibar']]} if state.get('minibar') else {}
        if late:
            body['applyLateSurcharge'] = True         # the approved late check-out is charged by the hotel's policy
        staff.post(f'{base}/charges', body)
        balance = staff.get(f'{BILLING}/{state["id"]}/folio')['balance']
        if balance > 0:
            method = booking.settle if booking.settle in ('CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET') else 'CASH'
            self.pay(staff, booking, balance, method, 'Thanh toán khi trả phòng')
        staff.post(f'{base}/key-returned', {})
        staff.post(f'{base}/finalize')
        rooms = []
        for index, line in enumerate(booking.lines):
            rooms += [(task['id'], line.room.code) for task in self.broadcast(self.actor(housekeeper), roomId=line.room.id)]
            self.tokens.pop((booking.key, index), None)
        self.log(f'Checked out {booking.booker.full_name} ({", ".join(l.room.code for l in booking.lines)})'
                 + (' after the approved late check-out' if late else ''))
        return rooms

    # ------------------------------------------------------------------ cash and accounts
    def close_previous_business_days(self, day):
        """Advance only completed, blocker-free accounting days; never silently fix operational issues."""
        accountant = self.actor('accountant')
        for _ in range(366):
            checklist = accountant.get(f'{FINANCE}/business-days/current')
            current = date.fromisoformat(checklist['businessDate'])
            if current >= day:
                return
            if not checklist['native'] or current.isoformat() > checklist['latestClosableDate'] or checklist['issues']:
                raise RuntimeError(f'Cannot close replay business date {current}: resolve its checklist before continuing')
            accountant.post(f'{FINANCE}/business-days/{current}/close',
                            query={'note': 'Chốt ngày đã hoàn tất trong dữ liệu mô phỏng'})
            updated = accountant.get(f'{FINANCE}/business-days/current')['businessDate']
            if updated <= current.isoformat():
                raise RuntimeError('Closing the business date did not advance it')
        raise RuntimeError('Too many unclosed business dates for replay')

    def open_cash(self, day, desk):
        self.close_previous_business_days(day)
        current = desk.get(f'{FINANCE}/cash-shifts/current')
        mode = current['mode']
        if mode not in ('OFF', 'DAILY', 'HANDOVER'):
            raise RuntimeError('Unknown cash shift mode')
        if mode == 'OFF' and current['shift'] is None:
            self.cash_open = False
            self.log('Cash shift mode OFF: cash entries remain in the cash book without a drawer shift')
            return
        if current['shift'] is None:
            desk.post(f'{FINANCE}/cash-shifts', {'openingCash': 2000000, 'note': 'Nhận quỹ đầu ngày'})
        self.cash_open = True

    def close_cash(self, day, desk):
        """Counts the drawer note by note; on one day it comes up 10.000 đ short. Returns whether it did."""
        current = desk.get(f'{FINANCE}/cash-shifts/current')
        if current['mode'] == 'OFF' and current['shift'] is None:
            return None
        if current['mode'] not in ('OFF', 'DAILY', 'HANDOVER') or current['shift'] is None:
            raise RuntimeError('Expected an active replay cash shift before closing')
        shift = current['shift']
        expected = shift['expectedCash']
        counted, rest = count_drawer(expected, self.rng.randint(4, 7) / 10)
        short = self.days_before(day) == SHORT_DAY and counted.get('10000', 0) > 0
        if short:
            counted['10000'] -= 1
            note = 'Thiếu 10.000đ so với sổ, có thể thối nhầm cho khách lúc đông; đã báo quản lý.'
        elif rest:
            note = f'Còn {dong(rest)} tiền lẻ không có mệnh giá để đếm, đã để riêng trong két.'
        else:
            note = 'Bàn giao đủ, khớp sổ.'
        desk.post(f'{FINANCE}/cash-shifts/{shift["id"]}/close', {'closeMethod': 'MANUAL', 'countedDenominations': counted,
                                                                 'handoverNote': note})
        self.log(f'Cash shift closed at {dong(expected - rest - (10000 if short else 0))} of {dong(expected)}')
        return short

    def opening_receivables(self, accountant):
        """Company balances carried over from the hotel's old books, some long overdue."""
        companies = {c['key']: c for c in COMPANIES}
        for key, total, overdue, settled, note in OPENING_RECEIVABLES:
            debt = accountant.post(f'{FINANCE}/debts', {
                'kind': 'AR', 'partyName': companies[key]['name'], 'total': total,
                'dueDate': (self.plan.today - timedelta(days=overdue)).isoformat(), 'note': note})
            if settled:
                accountant.post(f'{FINANCE}/debts/{debt["id"]}/settlements', {
                    'amount': settled, 'method': 'BANK_TRANSFER', 'reference': f'UNC {self.rng.randrange(1000, 9999)}',
                    'note': 'Công ty chuyển khoản trả một phần'}, headers=idempotency())
        self.log(f'Accountant entered {len(OPENING_RECEIVABLES)} opening receivables')

    def bank_expenses(self, day):
        for before, group, amount, note in BANK_EXPENSES:
            if self.days_before(day) == before:
                self.actor('accountant').post(f'{FINANCE}/cash-entries', {
                    'direction': 'OUT', 'group': group, 'amount': amount, 'method': 'BANK_TRANSFER', 'note': note},
                    headers=idempotency())
                self.log(f'Bank payment: {note}')

    def support(self, day, slot):
        """Support tickets: the hotel asks, its Agency or Admin answers."""
        for before, when, ticket, step, name, value, text in SUPPORT:
            if self.days_before(day) != before or when != slot:
                continue
            person = self.actor(name)
            if step == 'open':
                route = SUPPORT_AGENCY if name == 'agency' else SUPPORT_HOTEL
                created = person.post(route, {'category': value, 'content': text})
                self.tickets[ticket] = (route, created['id'])
                self.log(f'Support ticket opened by {name} ({value})')
                continue
            if ticket not in self.tickets:
                continue                 # opened before the replayed window
            route, ticket_id = self.tickets[ticket]
            if step == 'reply':
                person.post(f'{route}/{ticket_id}/messages', {'content': text})
            else:
                person.call('PUT', f'{route}/{ticket_id}/status', {'status': value})
            time.sleep(self.rng.uniform(5, 15))

    def accounting(self, day, accountant):
        """Issues the drafts of stays that left before `day` in code order, so invoice numbers follow the codes; the
        day's own checkouts wait for the next round."""
        drafts = sorted(accountant.get(EINVOICE, status='DRAFT', size=100)['items'], key=lambda i: i['code'])
        issued = 0
        companies = {self.booked[b.key]['id']: b.company for b in self.plan.bookings if b.company and b.key in self.booked}
        departed = {self.booked[b.key]['id']: b.departure for b in self.plan.bookings if b.key in self.booked}
        for invoice in drafts:
            company = companies.get(invoice['bookingId'])
            if company:
                accountant.call('PATCH', f'{EINVOICE}/{invoice["id"]}', {
                    'buyerName': invoice['buyerName'], 'buyerLegalName': company['name'], 'buyerTaxCode': company['tax_code'],
                    'buyerAddress': company['address'], 'buyerEmail': company['accounts']})
        for invoice in drafts:
            if departed.get(invoice['bookingId'], day) >= day:
                break
            self.invoice_no += 1
            accountant.post(f'{EINVOICE}/{invoice["id"]}/manual-issued', {
                'serial': invoice['serial'], 'invoiceNo': f'{self.invoice_no:08d}',
                'lookupCode': uuid.uuid5(uuid.NAMESPACE_URL, invoice['id']).hex[:12].upper()})
            issued += 1
        if drafts:
            self.log(f'Accountant issued {issued} of {len(drafts)} draft e-invoices')
        self.ota_due_dates(accountant)
        if day == self.plan.today - timedelta(days=8):
            debts = accountant.get(f'{FINANCE}/debts', kind='AP')['items']
            for debt in debts[:1]:
                accountant.post(f'{FINANCE}/debts/{debt["id"]}/settlements', {
                    'amount': int(round(debt["remaining"] / 2, -3)), 'method': 'BANK_TRANSFER',
                    'reference': f'UNC {self.rng.randrange(1000, 9999)}', 'note': 'Thanh toán đợt 1 tiền hàng'},
                    headers=idempotency())
                self.log(f'Paid half of {debt["code"]} to {debt["partyName"]}')

    def ota_bookings(self):
        return {self.booked[b.key]['id']: b for b in self.plan.bookings if b.settle == 'OTA_COLLECT' and b.key in self.booked}

    def ota_due_dates(self, accountant):
        """An OTA pays what it collected about a week after the guest leaves; the accountant notes when."""
        bookings = self.ota_bookings()
        for debt in accountant.get(f'{FINANCE}/debts', kind='AR', size=100)['items']:
            booking = bookings.get(debt['bookingId'])
            if booking and debt['dueDate'] is None and debt['remaining'] > 0:
                accountant.call('PATCH', f'{FINANCE}/debts/{debt["id"]}', {
                    'version': debt['version'], 'dueDate': (booking.departure + timedelta(days=7)).isoformat(),
                    'note': 'Agoda đối soát và chuyển tiền sau 7 ngày kể từ ngày trả phòng'})

    def company_debt(self, manager, accountant):
        booking = next((b for b in self.plan.bookings if b.settle == 'RECEIVABLE'), None)
        if booking is None:
            return
        booking_id = self.booked[booking.key]['id']
        balance = manager.get(f'{BILLING}/{booking_id}/folio')['balance']
        manager.post(f'{BILLING}/{booking_id}/receivable-transfers', {
            'amount': balance, 'partyName': booking.company['name'],
            'note': 'Chuyển công nợ công ty theo hợp đồng lưu trú'}, headers=idempotency())
        debt = next(d for d in accountant.get(f'{FINANCE}/debts', kind='AR', size=100)['items'] if d['bookingId'] == booking_id)
        debt = accountant.call('PATCH', f'{FINANCE}/debts/{debt["id"]}', {
            'version': debt['version'], 'dueDate': (booking.departure + timedelta(days=COMPANY_TERMS)).isoformat(),
            'note': f'Hợp đồng lưu trú: công ty thanh toán trong {COMPANY_TERMS} ngày kể từ ngày trả phòng'})
        accountant.post(f'{FINANCE}/debts/{debt["id"]}/settlements', {
            'amount': int(round(debt["remaining"] * 0.4, -3)), 'method': 'BANK_TRANSFER',
            'reference': f'UNC {self.rng.randrange(1000, 9999)}', 'note': 'Công ty tạm ứng 40% theo hợp đồng'},
            headers=idempotency())
        self.log(f'{booking.company["name"]}: stay moved to company debt, 40% received')

    def ota_payouts(self, accountant):
        """OTA payouts arrive about a week after the stay; younger ones stay open and the oldest one is late."""
        bookings = self.ota_bookings()
        due = sorted((b.departure, booking_id) for booking_id, b in bookings.items()
                     if b.departure <= self.plan.today - timedelta(days=6))
        paid = {booking_id for _, booking_id in due[1:]}
        for debt in accountant.get(f'{FINANCE}/debts', kind='AR', size=100)['items']:
            if debt['bookingId'] in paid and debt['remaining'] > 0:
                accountant.post(f'{FINANCE}/debts/{debt["id"]}/settlements', {
                    'amount': debt['remaining'], 'method': 'BANK_TRANSFER',
                    'reference': f'Đối soát OTA {self.rng.randrange(100000, 999999)}', 'note': 'OTA chuyển tiền thu hộ'},
                    headers=idempotency())

    def save_credentials(self):
        """Guest links for the in-house rooms, private to this instance's state directory."""
        rooms = {}
        for (key, index), token in self.tokens.items():
            booking = next(b for b in self.plan.bookings if b.key == key)
            rooms[booking.lines[index].room.code] = token
        path = self.state_dir / 'replay.json'
        path.write_text(json.dumps({'businessDate': self.plan.today.isoformat(), 'guestTokens': rooms}, indent=2))
        path.chmod(0o600)


def annhien_room(code):
    """The seed's room id: room 101 keeps the hotel's first room id, every other room adds its code."""
    return 'dev-room-b' if code == '101' else f'dev-room-b-{code}'


def prime(backend, mail, state_dir, log=None):
    """After a restore at wall time: fresh holds and guest requests, which would otherwise have expired or escalated."""
    log = log or say
    http = Http(backend)
    mailbox = Mail(mail)
    saved = json.loads((Path(state_dir) / 'replay.json').read_text())
    desk = Actor(http, mailbox, LOGINS['desk1'], hours=12).sign_in()
    now = datetime.now(ZONE)
    rooms = desk.get(f'/api/property/accommodations/{HOTEL}/rooms', size=100)
    rooms = rooms.get('items', rooms) if isinstance(rooms, dict) else rooms
    ready = [r for r in rooms if r['roomStatusId'] == 'dev-room-status-a' and r['code'] != OUT_OF_ORDER]
    callers = [('Lâm Hoàng Yến', '01628346275', ROOM_TYPES['DOUBLE']), ('Trương Đức Mạnh', '01273581946', ROOM_TYPES['SUITE'])]
    for name, phone, room_type in callers:
        arrival = datetime.combine(now.date() + timedelta(days=1), datetime.min.time(), ZONE).replace(hour=CHECK_IN_HOUR)
        departure = arrival.replace(hour=CHECK_OUT_HOUR) + timedelta(days=2)
        desk.post(f'{BOOKING}/bookings', {'booker': {'fullName': name, 'phone': phone}, 'checkIn': iso(arrival),
                                          'checkOut': iso(departure), 'source': 'DIRECT', 'status': 'HOLD',
                                          'rooms': [{'roomTypeId': room_type}], 'note': 'Khách gọi điện giữ phòng, chờ chuyển cọc'},
                  headers=idempotency())
    requests = [('supplies', 'Cho mình xin thêm 2 chai nước suối với ạ.'),
                ('house-keeping', 'Nhờ dọn phòng giúp mình lúc 10h nhé.')]
    for (code, token), (category, content) in zip(sorted(saved['guestTokens'].items()), requests):
        case = http.call('POST', f'/api/analytic/accommodations/{HOTEL}/guest-service-requests', token=token)
        http.call('POST', TASKS, {'category': category, 'content': content, **case}, token=token)
        log(f'Guest request from room {code}')
    log(f'Primed {len(callers)} holds and {min(len(requests), len(saved["guestTokens"]))} guest requests '
        f'({len(ready)} rooms ready)')


def replay(today, backend, mail, travel, state_dir, history_days=14, log=None):
    Replay(build(today, history_days), backend, mail, travel, state_dir, log).run()
