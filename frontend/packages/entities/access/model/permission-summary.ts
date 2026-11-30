// "Bạn được phép": the grants of a caller told as plain sentences, grouped by the work they belong to. Display only,
// never a source of grants. Verbs are the action copy of `permission-label.ts`; the nouns, group titles and the few
// phrases below are Vietnamese source copy translated through the shared UI catalog, like the labels there.
import { actionOf, actions, permissionLabel, resourceOf } from './permission-label';

/** The work a resource belongs to and the noun its verbs act on; an empty noun means the verbs read alone. */
const work: Record<string, { group: string; noun: string }> = {
  'booking.booking': { group: 'Đặt phòng', noun: 'đặt phòng' },

  'booking.stay': { group: 'Lưu trú và khách', noun: '' },
  'reservation.reservation': { group: 'Lưu trú và khách', noun: 'thông tin lưu trú' },
  'reservation.qr': { group: 'Lưu trú và khách', noun: 'mã QR lưu trú' },
  'guest.guest': { group: 'Lưu trú và khách', noun: 'thông tin khách lưu trú' },
  'guest.identity': { group: 'Lưu trú và khách', noun: 'giấy tờ của khách' },
  'guest.checkin_group': { group: 'Lưu trú và khách', noun: 'nhóm khách khai báo trước' },

  'task.task': { group: 'Công việc', noun: 'công việc' },
  'task.evidence': { group: 'Công việc', noun: 'bằng chứng hoàn thành' },

  'communication.channel': { group: 'Trao đổi', noun: 'kênh trao đổi' },
  'communication.message': { group: 'Trao đổi', noun: 'tin nhắn' },
  'communication.voice': { group: 'Trao đổi', noun: 'kênh thoại' },
  'chatbot.chat': { group: 'Trao đổi', noun: 'Trợ lý AI' },

  'finance.cash_shift': { group: 'Thu chi', noun: 'ca thu ngân' },
  'finance.cash_entry': { group: 'Thu chi', noun: 'phiếu thu chi' },
  'finance.debt': { group: 'Thu chi', noun: 'công nợ' },
  'finance.business_day': { group: 'Thu chi', noun: 'việc chốt ngày kinh doanh' },
  'billing.folio': { group: 'Thu chi', noun: 'folio' },
  'billing.payment': { group: 'Thu chi', noun: 'thanh toán' },

  'einvoice.invoice': { group: 'Hóa đơn điện tử', noun: 'hóa đơn điện tử' },
  'einvoice.provider': { group: 'Hóa đơn điện tử', noun: 'kết nối hóa đơn điện tử' },

  'inventory.item': { group: 'Kho', noun: 'hàng hóa' },
  'inventory.supplier': { group: 'Kho', noun: 'nhà cung cấp' },
  'inventory.document': { group: 'Kho', noun: 'chứng từ kho' },
  'inventory.service_order': { group: 'Kho', noun: 'đơn dịch vụ' },

  'pricing.rate': { group: 'Giá và khuyến mãi', noun: 'giá phòng' },
  'pricing.season': { group: 'Giá và khuyến mãi', noun: 'giá theo mùa' },
  'pricing.voucher': { group: 'Giá và khuyến mãi', noun: 'mã giảm giá' },

  'property.accommodation': { group: 'Phòng và cơ sở', noun: 'thông tin cơ sở' },
  'property.floor': { group: 'Phòng và cơ sở', noun: 'tầng' },
  'property.room_type': { group: 'Phòng và cơ sở', noun: 'hạng phòng' },
  'property.room': { group: 'Phòng và cơ sở', noun: 'phòng' },
  'property.room_status': { group: 'Phòng và cơ sở', noun: 'trạng thái phòng' },
  'property.pms_sync': { group: 'Phòng và cơ sở', noun: '' },

  'reporting.dashboard': { group: 'Báo cáo', noun: 'tổng quan' },
  'reporting.report': { group: 'Báo cáo', noun: 'báo cáo' },
  'reporting.night_audit': { group: 'Báo cáo', noun: 'kiểm toán đêm' },
  'reporting.analytics': { group: 'Báo cáo', noun: 'phân tích' },

  'audit.event': { group: 'Theo dõi vận hành', noun: 'nhật ký hoạt động' },
  'analytic.process': { group: 'Theo dõi vận hành', noun: 'quy trình vận hành' },

  'staff.account': { group: 'Nhân viên và quyền', noun: 'tài khoản nhân viên' },
  'staff.activity': { group: 'Nhân viên và quyền', noun: 'hoạt động của nhân viên' },
  'authorization.staff_access': { group: 'Nhân viên và quyền', noun: 'quyền của nhân viên' },
  'authorization.change': { group: 'Nhân viên và quyền', noun: 'lịch sử thay đổi quyền' },
  'authorization.delegation': { group: 'Nhân viên và quyền', noun: 'phạm vi ủy quyền' },

  'configuration.business_policy': { group: 'Cấu hình', noun: 'cấu hình nghiệp vụ' },
  'configuration.system_flag': { group: 'Cấu hình', noun: 'cấu hình hệ thống' },
  'authorization.permission': { group: 'Cấu hình', noun: 'danh mục quyền' },
};

/** Grants whose action does not read as a verb before the noun of its resource; each is a sentence of its own. */
const phrases: Record<string, string> = {
  'billing.folio.transfer_receivable': 'Chuyển số dư folio sang công nợ',
  'finance.cash_entry.void': 'Hủy phiếu thu chi',
  'finance.business_day.close': 'Chốt ngày kinh doanh',
  'inventory.document.void': 'Hủy chứng từ kho',
  'property.accommodation.suspend': 'Tạm ngưng cơ sở',
  'property.accommodation.resume': 'Tiếp tục hoạt động của cơ sở',
  'property.pms_sync.onboard': 'Thiết lập kết nối PMS lần đầu',
  'property.pms_sync.realtime': 'Đồng bộ PMS theo thời gian thực',
  'analytic.process.replay': 'Gửi lại sự kiện quy trình bị từ chối',
};

/** The order the groups read in; a group with no grant is left out. */
const groupOrder = [
  'Đặt phòng',
  'Lưu trú và khách',
  'Công việc',
  'Trao đổi',
  'Thu chi',
  'Hóa đơn điện tử',
  'Kho',
  'Giá và khuyến mãi',
  'Phòng và cơ sở',
  'Báo cáo',
  'Theo dõi vận hành',
  'Nhân viên và quyền',
  'Cấu hình',
] as const;
/** Where a grant the catalog does not know yet is listed, under its own name, so it never vanishes. */
const otherGroup = 'Quyền khác';
/** `{0}` the verbs and `{1}` the noun they act on; a language that puts the noun first swaps them in its catalog. */
const sentence = '{0} {1}.';

type Text = (key: string, ...values: unknown[]) => string;

export interface PermissionSummaryGroup {
  /** The group title in the caller's language. */
  title: string;
  /** What the caller may do in it, one plain sentence each. */
  sentences: string[];
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const verbOrder = Object.keys(actions);

/** Whether the catalog tells this grant as a sentence; a grant that fails it would be listed as "other". */
export function isPermissionSummarized(code: string): boolean {
  if (phrases[code]) return Object.hasOwn(work, resourceOf(code));
  return Object.hasOwn(work, resourceOf(code)) && Object.hasOwn(actions, actionOf(code));
}

/**
 * The caller's grants by work, each group as plain sentences ("Xem, tạo và hủy đặt phòng."), in the language of
 * `translate` and `locale` (the Intl tag that joins a list). Resources with the same verbs share one sentence, so
 * "Xem cấu hình nghiệp vụ, cấu hình hệ thống và danh mục quyền." stays one line. A repeated code counts once.
 */
export function permissionSummary(
  codes: readonly string[],
  { translate, locale }: { translate: Text; locale: string },
): PermissionSummaryGroup[] {
  const list = (items: string[]) => new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(items);
  const held = new Set(codes);
  const known = [...held].filter(isPermissionSummarized);
  const groups = groupOrder.map((group) => {
    const resources = Object.entries(work).filter(([, entry]) => entry.group === group);
    const lines = new Map<string, { verbs: string[]; nouns: string[] }>();
    const alone: string[] = [];
    for (const [resource, { noun }] of resources) {
      const mine = known.filter((code) => resourceOf(code) === resource);
      alone.push(...mine.filter((code) => phrases[code]).map((code) => phrases[code]!));
      const verbs = verbOrder.filter((action) => mine.some((code) => actionOf(code) === action && !phrases[code]));
      if (!verbs.length) continue;
      const line = lines.get(noun ? verbs.join('|') : resource) ?? { verbs, nouns: [] };
      line.nouns.push(noun);
      lines.set(noun ? verbs.join('|') : resource, line);
    }
    const told = [...lines.values()].map(({ verbs, nouns }) => {
      // Only the first verb opens the sentence; the others follow it in lower case.
      const spoken = list(
        verbs.map((verb, index) => (index ? lowerFirst(translate(actions[verb]!)) : translate(actions[verb]!))),
      );
      return nouns[0] ? translate(sentence, spoken, list(nouns.map((noun) => translate(noun)))) : `${spoken}.`;
    });
    return { title: translate(group), sentences: [...told, ...alone.map((phrase) => `${translate(phrase)}.`)] };
  });
  const unknown = [...held].filter((code) => !isPermissionSummarized(code));
  return [
    ...groups.filter((group) => group.sentences.length),
    ...(unknown.length
      ? [{ title: translate(otherGroup), sentences: unknown.map((code) => permissionLabel(code, translate)) }]
      : []),
  ];
}
