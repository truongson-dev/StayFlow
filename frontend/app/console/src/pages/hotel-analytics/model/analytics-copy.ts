import type { AnalyticsNotice, AnalyticsShare } from '@repo/entities/report';
import { bookingSourceLabels } from '@repo/entities/booking';
import type { Translate } from '@repo/shared/i18n';
import { countryName } from '@repo/shared/lib';

/** The glyph a notice carries; the page maps each name to its icon. */
export type NoticeIcon =
  | 'clock'
  | 'guest'
  | 'guests'
  | 'globe'
  | 'channel'
  | 'up'
  | 'down'
  | 'wallet'
  | 'due'
  | 'calendar'
  | 'lead'
  | 'alert'
  | 'room';

export interface NoticeLine {
  code: string;
  /** INFO, CAUTION or ALERT, as the backend decided it; unknown tones read as INFO. */
  tone: 'info' | 'caution' | 'alert';
  icon: NoticeIcon;
  text: string;
}

/** What turns an amount or a number into text in the active language. */
export interface AnalyticsFormat {
  t: Translate;
  intl: string;
  money: (amount: number) => string;
  /** Vietnamese names of the payment methods, owned by the Console's back-office copy. */
  methods: Readonly<Record<string, string>>;
}

const other = 'OTHER';
const homeCountry = 'VN';

const ageBandLabels: Readonly<Record<string, string>> = {
  UNDER_18: 'Dưới 18',
  A18_29: '18–29',
  A30_44: '30–44',
  A45_59: '45–59',
  A60_PLUS: 'Từ 60',
};
const genderLabels: Readonly<Record<string, string>> = { male: 'Nam', female: 'Nữ', other: 'Khác' };
const expenseLabels: Readonly<Record<string, string>> = {
  SUPPLIER: 'Nhập hàng',
  SALARY: 'Lương',
  UTILITY: 'Điện nước',
  OTHER: 'Khác',
};
/** The cost that caused a rise in money out, worded to follow "chủ yếu do". */
const expenseCauses: Readonly<Record<string, string>> = {
  SUPPLIER: 'nhập hàng',
  SALARY: 'lương',
  UTILITY: 'điện nước',
  OTHER: 'các khoản chi khác',
};
const leadTimeLabels: Readonly<Record<string, string>> = {
  SAME_DAY: 'Trong ngày',
  DAYS_1_3: '1–3 ngày',
  DAYS_4_7: '4–7 ngày',
  DAYS_8_30: '8–30 ngày',
  OVER_30: 'Trên 30 ngày',
};

/** A share's name as the owner reads it: a known code through its catalog copy, a hotel-given name as it is. */
export type ShareKind = 'nationality' | 'age' | 'gender' | 'source' | 'expense' | 'method' | 'leadTime' | 'roomType';

export function shareLabel(
  kind: ShareKind,
  share: Pick<AnalyticsShare, 'key' | 'label'>,
  { t, intl, methods }: AnalyticsFormat,
) {
  const { key } = share;
  if (kind === 'nationality') return key === other ? t('Khác') : (countryName(key, intl) ?? key);
  // A room type's name is hotel data; its "everything else" slice arrives unnamed.
  if (kind === 'roomType') return key === other ? t('Khác') : (share.label ?? key);
  if (kind === 'source') {
    if (key === other) return t('Khác');
    const label = (bookingSourceLabels as Readonly<Record<string, { key: string }>>)[key];
    return label ? t(label.key) : key;
  }
  const names =
    kind === 'age'
      ? ageBandLabels
      : kind === 'gender'
        ? genderLabels
        : kind === 'expense'
          ? expenseLabels
          : kind === 'method'
            ? methods
            : leadTimeLabels;
  const name = names[key];
  return name ? t(name) : key;
}

const text = (value: AnalyticsNotice['params'][string] | undefined) => (value === undefined ? '' : String(value));
const count = (value: AnalyticsNotice['params'][string] | undefined) => (typeof value === 'number' ? value : 0);

/**
 * One plain sentence for a notice, or null for a code this version does not know (a notice added to the backend later
 * is left out rather than shown half-worded). [previous] is the span the response compared the figures with, as words
 * ("22/10 – 31/10").
 */
export function noticeLine(notice: AnalyticsNotice, format: AnalyticsFormat, previous: string): NoticeLine | null {
  const { t, intl, money } = format;
  const { params } = notice;
  const number = (value: number) => new Intl.NumberFormat(intl, { maximumFractionDigits: 1 }).format(value);
  const sentence = (icon: NoticeIcon, line: string): NoticeLine => ({
    code: notice.code,
    tone: notice.tone === 'ALERT' ? 'alert' : notice.tone === 'CAUTION' ? 'caution' : 'info',
    icon,
    text: line,
  });
  switch (notice.code) {
    case 'GUEST_LONGER_STAY':
      return sentence(
        'clock',
        t(
          'Khách {0} ở trung bình {1} đêm, gấp {2} lần khách {3}',
          countryName(text(params.nationality), intl) ?? text(params.nationality),
          number(count(params.nights)),
          number(count(params.ratio)),
          countryName(homeCountry, intl) ?? homeCountry,
        ),
      );
    case 'GUEST_SMALL_PARTIES':
      return sentence('guest', t('{0}% lượt lưu trú chỉ có một hoặc hai khách', count(params.percent)));
    case 'GUEST_LARGE_PARTIES':
      return sentence('guests', t('{0}% lượt lưu trú có từ ba khách trở lên', count(params.percent)));
    case 'GUEST_FOREIGN_SHIFT':
      return sentence(
        'globe',
        params.direction === 'UP'
          ? t(
              'Khách nước ngoài tăng từ {0}% lên {1}% so với {2}',
              count(params.previousPercent),
              count(params.percent),
              previous,
            )
          : t(
              'Khách nước ngoài giảm từ {0}% xuống {1}% so với {2}',
              count(params.previousPercent),
              count(params.percent),
              previous,
            ),
      );
    case 'GUEST_TOP_AGE':
      return sentence(
        'guests',
        t(
          'Nhóm tuổi {0} đông nhất, chiếm {1}%',
          shareLabel('age', { key: text(params.band), label: null }, format).toLocaleLowerCase(intl),
          count(params.percent),
        ),
      );
    case 'GUEST_TOP_SOURCE':
      return sentence(
        'channel',
        t(
          'Kênh đặt phòng nhiều nhất là {0}, chiếm {1}%',
          shareLabel('source', { key: text(params.source), label: null }, format),
          count(params.percent),
        ),
      );
    case 'CASH_OUT_UP': {
      const cause = expenseCauses[text(params.cause)];
      return sentence(
        'up',
        cause
          ? t('Tiền ra tăng {0}%, chủ yếu do {1}', count(params.percent), t(cause))
          : t('Tiền ra tăng {0}% so với {1}', count(params.percent), previous),
      );
    }
    case 'CASH_OUT_DOWN':
      return sentence('down', t('Tiền ra giảm {0}% so với {1}', count(params.percent), previous));
    case 'CASH_RECEIVABLE_OPEN':
      return sentence('wallet', t('Còn {0} chưa thu về', money(count(params.amount))));
    case 'CASH_PAYABLE_DUE_SOON':
      return sentence('due', t('Đến hết 7 ngày tới phải trả {0}, kể cả khoản đã quá hạn', money(count(params.amount))));
    case 'DEMAND_WEEKEND_BUSIER':
      return sentence('calendar', t('Thứ Sáu và Thứ Bảy kín hơn ngày thường {0}%', count(params.percent)));
    case 'DEMAND_WEEKEND_QUIETER':
      return sentence('calendar', t('Thứ Sáu và Thứ Bảy vắng hơn ngày thường {0}%', count(params.percent)));
    case 'DEMAND_LEAD_TIME':
      return sentence('lead', t('Khách đặt trước trung bình {0} ngày', count(params.days)));
    case 'DEMAND_LEAD_SAME_DAY':
      return sentence('lead', t('Khách thường đặt ngay trong ngày đến'));
    case 'DEMAND_CANCELLED':
      return sentence('alert', t('{0}% đặt phòng bị hủy hoặc không đến', count(params.percent)));
    case 'DEMAND_TOP_ROOM_TYPE':
      return sentence(
        'room',
        t('Hạng phòng {0} được chọn nhiều nhất, chiếm {1}%', text(params.name), count(params.percent)),
      );
    default:
      return null;
  }
}
