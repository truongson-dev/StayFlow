import type { Translate } from '@repo/shared/i18n';
import type { HelpContent } from '@di/ui/desktop.web';

/*
 * What every figure on the dashboard and the reports means, in plain words: one sentence for the figure and one small
 * worked example. One entry per figure, whichever screen shows it, so a figure reads the same on Tổng quan, in a report
 * table, on its overview card and in the night audit. Each text states what the backend really computes (reporting
 * context: RevenueRecognition, DashboardCalculator, ReportBuilders, NightAuditor); where a figure is not what its name
 * suggests the text says so. Values are Vietnamese source keys translated at render (`number-help-messages.ts`).
 */
const entries = {
  // Room performance
  occupancy: [
    'Tỷ lệ phòng đã bán một đêm trên số phòng có thể bán, tính theo từng đêm.',
    'Ví dụ: 10 phòng có thể bán, 7 phòng đã bán một đêm thì công suất là 70%.',
  ],
  adr: [
    'Trung bình mỗi phòng bán được bao nhiêu tiền phòng một đêm (chưa VAT, chưa trừ giảm giá).',
    'Ví dụ: 10 phòng-đêm thu 8.000.000 ₫ thì ADR là 800.000 ₫.',
  ],
  revpar: [
    'Tiền phòng trung bình trên mỗi phòng có thể bán, kể cả phòng trống (chưa VAT, chưa trừ giảm giá).',
    'Ví dụ: 20 phòng có thể bán, thu 8.000.000 ₫ tiền phòng qua đêm thì RevPAR là 400.000 ₫.',
  ],
  sold: [
    'Số phòng đã bán một đêm trong ngày (đang ở hoặc đã trả phòng); thuê theo giờ không tính.',
    'Ví dụ: 12 phòng có đêm tính tiền trong ngày thì Phòng bán là 12.',
  ],
  available: [
    'Số phòng có thể bán vào cuối ngày, không tính phòng đang bảo trì.',
    'Ví dụ: 20 phòng, 2 phòng đang bảo trì thì Phòng sẵn có là 18.',
  ],
  dayUse: [
    'Số phòng thuê theo giờ; không tính vào công suất phòng, giá phòng bình quân và RevPAR.',
    'Ví dụ: 2 phòng thuê theo giờ thì Lượt trong ngày là 2.',
  ],
  overnightRevenue: [
    'Tiền phòng của các đêm đã bán, chưa trừ giảm giá, chưa VAT.',
    'Ví dụ: 3 phòng, mỗi phòng 800.000 ₫ một đêm thì được 2.400.000 ₫.',
  ],
  dayUseRevenue: [
    'Tiền phòng của các lượt thuê theo giờ, chưa VAT.',
    'Ví dụ: 2 lượt thuê, mỗi lượt 150.000 ₫ thì được 300.000 ₫.',
  ],
  roomNights: [
    'Số đêm phòng đã bán: mỗi phòng ở một đêm tính là 1 phòng-đêm.',
    'Ví dụ: 2 phòng ở 3 đêm là 6 phòng-đêm.',
  ],
  // Money
  roomMoney: [
    'Tổng tiền phòng của các đêm khách đã ở, cộng cả thuê theo giờ; chưa trừ giảm giá, chưa VAT.',
    'Ví dụ: 3 đêm, mỗi đêm 500.000 ₫ thì tiền phòng là 1.500.000 ₫.',
  ],
  revenue: [
    'Tiền phòng, dịch vụ, phụ thu và phí sau khi trừ giảm giá, chưa VAT; không phải tiền đã thu.',
    'Ví dụ: tiền phòng 5.000.000 ₫, giảm giá 1.000.000 ₫, dịch vụ 2.000.000 ₫ thì doanh thu là 6.000.000 ₫.',
  ],
  service: [
    'Tiền dịch vụ khách đã dùng, tính vào ngày phát sinh, chưa VAT.',
    'Ví dụ: 2 chai nước 20.000 ₫ và 1 bữa sáng 150.000 ₫ thì dịch vụ là 190.000 ₫.',
  ],
  surcharge: [
    'Các khoản phụ thu thêm vào đặt phòng (ví dụ nhận phòng sớm), tính vào ngày ghi, chưa VAT.',
    'Ví dụ: nhận phòng sớm 100.000 ₫ và thêm giường 150.000 ₫ thì phụ thu là 250.000 ₫.',
  ],
  discount: [
    'Phần giảm giá của các đêm khách ở; hiện số dương nhưng được trừ đi khi tính Doanh thu.',
    'Ví dụ: tiền phòng 5.000.000 ₫, giảm giá 1.000.000 ₫ thì còn 4.000.000 ₫.',
  ],
  adjustment: [
    'Các khoản cộng hoặc trừ tay trên chi phí của khách, tính vào ngày thao tác; có thể âm.',
    'Ví dụ: trừ bớt 50.000 ₫ cho khách thì điều chỉnh là -50.000 ₫.',
  ],
  fees: [
    'Phí giữ lại khi khách hủy hoặc không đến, đã trừ phần được miễn; không có VAT.',
    'Ví dụ: thu phí hủy 300.000 ₫, sau đó miễn 100.000 ₫ thì còn 200.000 ₫.',
  ],
  vat: [
    'VAT tính trên các khoản bán trong kỳ, tách riêng và chưa nằm trong tiền bán.',
    'Ví dụ: doanh thu 1.000.000 ₫ chịu VAT 10% thì VAT là 100.000 ₫.',
  ],
  bookings: [
    'Số đặt phòng hoặc lưu trú có doanh thu hoặc phí trong kỳ, mỗi cái đếm một lần; không phải số khách.',
    'Ví dụ: 1 đặt phòng gồm 3 phòng, ở 2 đêm vẫn chỉ tính là 1.',
  ],
  bookingsByPeriod: [
    'Số đặt phòng hoặc lưu trú có doanh thu hoặc phí trong kỳ, mỗi cái đếm một lần; không phải số khách.',
    'Ví dụ: 1 đặt phòng ở 2 ngày tính 1 ở mỗi ngày nhưng chỉ 1 ở dòng Tổng.',
  ],
  // Services and stock
  serviceQty: ['Số lượng món đã phục vụ trong kỳ.', 'Ví dụ: bán 5 chai nước thì Số lượng là 5.'],
  serviceMoney: [
    'Tiền các món đã phục vụ trong kỳ (chưa VAT), lấy từ đơn dịch vụ của mọi khách nên có thể khác cột Dịch vụ của báo cáo doanh thu.',
    'Ví dụ: 5 chai nước, mỗi chai 20.000 ₫ thì được 100.000 ₫.',
  ],
  stock: [
    'Số lượng còn lại vào cuối ngày cuối của khoảng đã chọn.',
    'Ví dụ: đầu kỳ 10 chai, nhập 5, xuất 3 thì tồn cuối kỳ là 12.',
  ],
  received: [
    'Số lượng nhập kho trong kỳ theo các phiếu đã ghi sổ.',
    'Ví dụ: hai phiếu nhập 10 và 5 chai thì Nhập là 15.',
  ],
  issued: [
    'Số lượng xuất kho trong kỳ, gồm cả hàng dùng cho đơn dịch vụ.',
    'Ví dụ: xuất 3 chai theo phiếu và 2 chai cho đơn dịch vụ thì Xuất là 5.',
  ],
  stockValue: [
    'Tồn cuối kỳ nhân với giá của lần nhập gần nhất; mặt hàng chưa từng nhập hiện 0.',
    'Ví dụ: tồn 12 chai, lần nhập gần nhất 10.000 ₫ một chai thì giá trị tồn là 120.000 ₫.',
  ],
  // Guests
  guestStays: [
    'Số lần khách này đã thật sự nhận phòng (đang ở hoặc đã trả phòng).',
    'Ví dụ: đặt 3 lần, nhận phòng 2 lần thì hiện 2.',
  ],
  guestNights: [
    'Tổng số đêm của các lần ở này, tính trọn cả hồ sơ, kể cả phần nằm ngoài khoảng ngày đã chọn.',
    'Ví dụ: một lần ở 3 đêm mà 1 đêm nằm ngoài khoảng ngày vẫn tính đủ 3.',
  ],
  guestRevenue: [
    'Doanh thu của mọi đặt phòng của khách này trong kỳ, kể cả phí hủy hoặc không đến; chưa VAT.',
    'Ví dụ: hai đặt phòng 3.000.000 ₫ và 1.500.000 ₫ thì doanh thu là 4.500.000 ₫.',
  ],
  // Debts
  debtKind: [
    'Phải thu là tiền người khác còn nợ bạn; phải trả là tiền bạn còn nợ.',
    'Ví dụ: khách nợ 500.000 ₫ là Phải thu; nợ nhà cung cấp 2.000.000 ₫ là Phải trả.',
  ],
  debtTotal: ['Số tiền nợ lúc phát sinh.', 'Ví dụ: ghi nợ 1.000.000 ₫ thì Tổng là 1.000.000 ₫.'],
  debtSettled: ['Phần đã thanh toán.', 'Ví dụ: đã trả 400.000 ₫ trên khoản nợ 1.000.000 ₫.'],
  debtRemaining: [
    'Phần còn phải thu hoặc phải trả, bằng Tổng trừ Đã trả.',
    'Ví dụ: nợ 1.000.000 ₫, đã trả 400.000 ₫ thì còn lại 600.000 ₫.',
  ],
  debtAging: [
    'Khoản nợ đã quá hạn bao lâu so với hôm nay.',
    'Ví dụ: hạn trả đã qua 20 ngày thì thuộc nhóm Quá hạn 1–30 ngày.',
  ],
  // Cash shifts
  cashOpening: ['Tiền mặt có sẵn trong két lúc mở ca.', 'Ví dụ: mở ca với 2.000.000 ₫ thì Đầu ca là 2.000.000 ₫.'],
  cashExpected: [
    'Số tiền mặt lẽ ra phải có trong két khi đóng ca: Đầu ca cộng tiền thu, trừ tiền chi.',
    'Ví dụ: đầu ca 2.000.000 ₫, thu 3.000.000 ₫, chi 500.000 ₫ thì dự kiến 4.500.000 ₫.',
  ],
  cashCounted: [
    'Số tiền mặt nhân viên đếm được trong két khi đóng ca.',
    'Ví dụ: đếm được 4.400.000 ₫ thì Đếm thực tế là 4.400.000 ₫.',
  ],
  cashVariance: [
    'Đếm thực tế trừ Dự kiến: số âm là thiếu tiền, số dương là thừa tiền.',
    'Ví dụ: dự kiến 4.500.000 ₫, đếm 4.400.000 ₫ thì chênh lệch là -100.000 ₫.',
  ],
  // Vouchers
  voucherUses: [
    'Số lần mã được áp dụng vào đặt phòng trong kỳ.',
    'Ví dụ: mã được dùng cho 4 đặt phòng thì Số lần dùng là 4.',
  ],
  voucherDiscount: [
    'Tổng số tiền đã giảm nhờ mã này trong kỳ.',
    'Ví dụ: 4 lần dùng, mỗi lần giảm 50.000 ₫ thì Tổng giảm là 200.000 ₫.',
  ],
  // Tax (issued e-invoices)
  taxBase: [
    'Tiền hàng trên các hóa đơn điện tử đã phát hành trong kỳ, chưa VAT.',
    'Ví dụ: hóa đơn bán 1.000.000 ₫ chưa VAT thì Trước thuế là 1.000.000 ₫.',
  ],
  taxRate: ['Mức VAT ghi trên hóa đơn.', 'Ví dụ: hóa đơn tính VAT 10% thì Thuế suất là 10%.'],
  taxAmount: [
    'Số VAT ghi trên các hóa đơn điện tử đã phát hành trong kỳ.',
    'Ví dụ: tiền hàng 1.000.000 ₫, thuế suất 10% thì Tiền thuế là 100.000 ₫.',
  ],
  taxTotal: [
    'Tiền hàng cộng VAT trên các hóa đơn điện tử đã phát hành trong kỳ.',
    'Ví dụ: tiền hàng 1.000.000 ₫ cộng VAT 100.000 ₫ thì Tổng là 1.100.000 ₫.',
  ],
  // Charts and cards of the dashboard and report overview
  roomStatus: [
    'Số phòng theo tình trạng ngay lúc này, không đổi theo ngày bạn chọn.',
    'Ví dụ: 20 phòng gồm 12 đang có khách, 5 sẵn sàng, 2 cần dọn dẹp, 1 bảo trì.',
  ],
  trendRevenue: [
    'Doanh thu của từng ngày (hoặc tháng) trong khoảng đã chọn.',
    'Ví dụ: chọn 7 ngày thì có 7 điểm, mỗi điểm là doanh thu của một ngày.',
  ],
  trendOccupancy: [
    'Công suất phòng của từng ngày trong khoảng đã chọn.',
    'Ví dụ: ngày bán 7 trong 10 phòng có thể bán thì điểm của ngày đó là 70%.',
  ],
  ranking: [
    'Xếp hạng theo số liệu đang xem; chỉ hiện 8 mục cao nhất, bảng bên dưới có đủ.',
    'Ví dụ: có 12 nguồn thì biểu đồ chỉ hiện 8 nguồn cao nhất.',
  ],
  revenueBreakdown: [
    'Doanh thu của cả kỳ gồm những khoản nào; Giảm giá hiện số âm vì được trừ đi.',
    'Ví dụ: tiền phòng 5.000.000 ₫, giảm giá -1.000.000 ₫ thì cộng lại còn 4.000.000 ₫.',
  ],
  // Dashboard: needs attention (right now unless stated)
  stateReserved: [
    'Số phòng đã đến giờ nhận phòng mà khách chưa nhận, tính ngay lúc này.',
    'Ví dụ: khách hẹn 14:00, đến 15:00 vẫn chưa nhận thì phòng đó được đếm.',
  ],
  stateArriving: [
    'Số phòng có khách hẹn nhận phòng hôm nay nhưng chưa đến giờ nhận, tính ngay lúc này.',
    'Ví dụ: lúc 10:00, khách hẹn nhận phòng 14:00 thì phòng đó được đếm.',
  ],
  stateDeparting: [
    'Số phòng có khách đang ở và sẽ trả phòng hôm nay, chưa đến giờ trả, tính ngay lúc này.',
    'Ví dụ: lúc 9:00, khách trả phòng lúc 12:00 thì phòng đó được đếm.',
  ],
  stateOverdue: [
    'Số phòng khách vẫn đang ở dù đã quá giờ trả phòng, tính ngay lúc này.',
    'Ví dụ: giờ trả phòng 12:00, đến 13:00 khách vẫn ở thì phòng đó được đếm.',
  ],
  tasksHousekeeping: [
    'Số việc buồng phòng chưa xong, kể cả việc đã có người nhận, tính ngay lúc này.',
    'Ví dụ: 3 việc chưa ai nhận và 2 việc đang làm thì hiện 5.',
  ],
  tasksMaintenance: [
    'Số việc bảo trì chưa xong, kể cả việc đã có người nhận, tính ngay lúc này.',
    'Ví dụ: 1 việc chưa ai nhận và 1 việc đang sửa thì hiện 2.',
  ],
  debtsOpen: [
    'Số khoản nợ chưa trả hết, cả khoản khách nợ lẫn khoản bạn nợ nhà cung cấp; đếm khoản, không phải số tiền, tính ngay lúc này.',
    'Ví dụ: 2 khoản khách nợ và 1 khoản nợ nhà cung cấp thì hiện 3; số tiền xem ở báo cáo Công nợ.',
  ],
  stockLow: [
    'Số mặt hàng tồn kho bằng hoặc dưới mức cảnh báo, tính đến cuối ngày đã chọn.',
    'Ví dụ: nước suối cảnh báo ở 10 chai, còn 8 chai thì được đếm.',
  ],
  // Night audit checks
  auditOccupiedNoGuest: [
    'Phòng đang báo có khách nhưng hệ thống không thấy ai đang ở; chỉ kiểm tra cho hôm nay.',
    'Ví dụ: phòng 101 báo Đang có khách nhưng khách đã trả phòng từ sáng.',
  ],
  auditAvailableWithGuest: [
    'Phòng đang báo Sẵn sàng hoặc Cần dọn dẹp nhưng vẫn có khách đang ở; chỉ kiểm tra cho hôm nay.',
    'Ví dụ: phòng 202 báo Sẵn sàng nhưng khách chưa trả phòng.',
  ],
  auditHousekeepingOver24h: [
    'Việc buồng phòng chưa xong đã mở hơn 24 giờ tính đến lúc kiểm.',
    'Ví dụ: việc dọn phòng tạo tối qua mà chưa xong thì được đếm.',
  ],
  auditOverdueCheckout: [
    'Số lưu trú đã quá giờ trả phòng mà khách chưa trả; đếm theo lưu trú, không đếm theo phòng.',
    'Ví dụ: một phòng có 2 lưu trú cùng quá giờ thì đếm 2.',
  ],
  auditCashShiftNotClosed: [
    'Ca thu ngân của ngày trước ngày kiểm vẫn chưa đóng.',
    'Ví dụ: kiểm ngày 10/11 mà ca mở ngày 9/11 chưa đóng thì hiện 1.',
  ],
  auditEinvoiceStuck: [
    'Hóa đơn điện tử gửi đi hơn 24 giờ mà chưa có kết quả.',
    'Ví dụ: hóa đơn gửi tối qua vẫn đang chờ thì được đếm.',
  ],
  // Business day close
  closeDepartures: [
    'Khách còn ở dù giờ trả phòng dự kiến đã đến hoặc sẽ đến trước giờ chốt.',
    'Ví dụ: khách trả phòng 12:00 nhưng chưa trả mà đã đến giờ chốt thì phải xử lý.',
  ],
  closeArrivals: [
    'Đặt phòng giữ chỗ đã hết hạn giữ, hoặc khách không đến đã quá hạn mà chưa được hủy hay đánh dấu không đến.',
    'Ví dụ: giữ chỗ hết hạn từ hôm qua mà chưa hủy thì hiện ở đây.',
  ],
  closeCashShift: [
    'Còn ca thu ngân của ngày chốt hoặc trước đó chưa đóng.',
    'Ví dụ: ca mở sáng nay chưa đóng thì cần đóng trước khi chốt ngày.',
  ],
  closeRoomOccupancy: [
    'Trạng thái phòng không khớp với khách đang ở: phòng báo có khách mà không ai ở, hoặc báo trống mà vẫn có khách.',
    'Ví dụ: phòng 305 báo Sẵn sàng nhưng khách chưa trả phòng.',
  ],
} as const satisfies Record<string, readonly [meaning: string, example: string]>;

export type NumberHelpKey = keyof typeof entries;

/** The explanation of one figure, in the reader's language. */
export function numberHelp(key: NumberHelpKey, translate: Translate): HelpContent {
  const [meaning, example] = entries[key];
  return { meaning: translate(meaning), example: translate(example) };
}

const businessStateKeys: Readonly<Record<string, NumberHelpKey>> = {
  RESERVED: 'stateReserved',
  ARRIVING: 'stateArriving',
  DEPARTING: 'stateDeparting',
  OVERDUE: 'stateOverdue',
};
const dashboardExceptionKeys: Readonly<Record<string, NumberHelpKey>> = {
  HOUSEKEEPING_OPEN: 'tasksHousekeeping',
  MAINTENANCE_OPEN: 'tasksMaintenance',
  DEBTS_UNSETTLED: 'debtsOpen',
  STOCK_LOW: 'stockLow',
};
const nightAuditKindKeys: Readonly<Record<string, NumberHelpKey>> = {
  OCCUPIED_NO_GUEST: 'auditOccupiedNoGuest',
  AVAILABLE_WITH_GUEST: 'auditAvailableWithGuest',
  HOUSEKEEPING_OVER_24H: 'auditHousekeepingOver24h',
  OVERDUE_CHECKOUT: 'auditOverdueCheckout',
  CASH_SHIFT_NOT_CLOSED: 'auditCashShiftNotClosed',
  EINVOICE_STUCK: 'auditEinvoiceStuck',
};

const byCode = (keys: Readonly<Record<string, NumberHelpKey>>, code: string, translate: Translate) =>
  Object.hasOwn(keys, code) ? numberHelp(keys[code]!, translate) : undefined;

/** The explanation of a room business state tile; a code the backend added later has none rather than a wrong one. */
export const businessStateHelp = (code: string, translate: Translate) => byCode(businessStateKeys, code, translate);
export const dashboardExceptionHelp = (code: string, translate: Translate) =>
  byCode(dashboardExceptionKeys, code, translate);
export const nightAuditKindHelp = (code: string, translate: Translate) => byCode(nightAuditKindKeys, code, translate);
