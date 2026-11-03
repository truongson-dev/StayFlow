/** Plain-language explanations of dashboard and report figures (`lib/number-help.ts`); Vietnamese source keys. */
export const numberHelpMessages = {
  'Tỷ lệ phòng đã bán một đêm trên số phòng có thể bán, tính theo từng đêm.': {
    en: 'Share of rooms sold for a night out of the rooms that could be sold, counted night by night.',
    ko: '판매 가능한 객실 중 하룻밤 판매된 객실의 비율로, 밤마다 계산합니다.',
  },
  'Ví dụ: 10 phòng có thể bán, 7 phòng đã bán một đêm thì công suất là 70%.': {
    en: 'Example: 10 rooms could be sold and 7 were sold for the night, so occupancy is 70%.',
    ko: '예: 판매 가능한 객실 10개 중 7개가 판매되면 객실 가동률은 70%입니다.',
  },
  'Trung bình mỗi phòng bán được bao nhiêu tiền phòng một đêm (chưa VAT, chưa trừ giảm giá).': {
    en: 'On average, how much room money each sold room brings in for a night (before VAT, before discounts).',
    ko: '판매된 객실 1실이 하룻밤에 평균 얼마의 객실 요금을 벌어들이는지 나타냅니다(VAT 제외, 할인 차감 전).',
  },
  'Ví dụ: 10 phòng-đêm thu 8.000.000 ₫ thì ADR là 800.000 ₫.': {
    en: 'Example: 10 room-nights bring in 8,000,000 ₫, so ADR is 800,000 ₫.',
    ko: '예: 10객실·박이 8,000,000 ₫를 벌면 ADR은 800,000 ₫입니다.',
  },
  'Tiền phòng trung bình trên mỗi phòng có thể bán, kể cả phòng trống (chưa VAT, chưa trừ giảm giá).': {
    en: 'Average room money per room that could be sold, empty rooms included (before VAT, before discounts).',
    ko: '빈 객실을 포함해 판매 가능한 객실 1실당 평균 객실 요금입니다(VAT 제외, 할인 차감 전).',
  },
  'Ví dụ: 20 phòng có thể bán, thu 8.000.000 ₫ tiền phòng qua đêm thì RevPAR là 400.000 ₫.': {
    en: 'Example: 20 rooms could be sold and overnight room money is 8,000,000 ₫, so RevPAR is 400,000 ₫.',
    ko: '예: 판매 가능한 객실 20개에 숙박 객실 요금이 8,000,000 ₫이면 RevPAR는 400,000 ₫입니다.',
  },
  'Số phòng đã bán một đêm trong ngày (đang ở hoặc đã trả phòng); thuê theo giờ không tính.': {
    en: 'Rooms sold for a night on that day (in house or checked out); hourly stays are not counted.',
    ko: '그날 하룻밤 판매된 객실 수입니다(투숙 중 또는 퇴실 완료). 시간제 이용은 포함하지 않습니다.',
  },
  'Ví dụ: 12 phòng có đêm tính tiền trong ngày thì Phòng bán là 12.': {
    en: 'Example: 12 rooms had a charged night that day, so Rooms sold is 12.',
    ko: '예: 그날 숙박 요금이 부과된 객실이 12개면 판매 객실은 12입니다.',
  },
  'Số phòng có thể bán vào cuối ngày, không tính phòng đang bảo trì.': {
    en: 'Rooms that could be sold at the end of the day, not counting rooms under maintenance.',
    ko: '하루가 끝날 때 판매 가능한 객실 수로, 정비 중인 객실은 제외합니다.',
  },
  'Ví dụ: 20 phòng, 2 phòng đang bảo trì thì Phòng sẵn có là 18.': {
    en: 'Example: 20 rooms with 2 under maintenance gives 18 available rooms.',
    ko: '예: 객실 20개 중 2개가 정비 중이면 판매 가능 객실은 18입니다.',
  },
  'Số phòng thuê theo giờ; không tính vào công suất phòng, giá phòng bình quân và RevPAR.': {
    en: 'Rooms rented by the hour; not counted in occupancy, average room price or RevPAR.',
    ko: '시간제로 대여한 객실 수로, 객실 가동률·평균 객실 요금·RevPAR에는 포함하지 않습니다.',
  },
  'Ví dụ: 2 phòng thuê theo giờ thì Lượt trong ngày là 2.': {
    en: 'Example: 2 rooms rented by the hour gives 2 day-use rentals.',
    ko: '예: 시간제로 대여한 객실이 2개면 당일 이용은 2입니다.',
  },
  'Tiền phòng của các đêm đã bán, chưa trừ giảm giá, chưa VAT.': {
    en: 'Room money of the nights sold, before discounts and before VAT.',
    ko: '판매된 숙박의 객실 요금으로, 할인 차감 전이며 VAT를 제외한 금액입니다.',
  },
  'Ví dụ: 3 phòng, mỗi phòng 800.000 ₫ một đêm thì được 2.400.000 ₫.': {
    en: 'Example: 3 rooms at 800,000 ₫ a night gives 2,400,000 ₫.',
    ko: '예: 객실 3개가 하룻밤 800,000 ₫씩이면 2,400,000 ₫입니다.',
  },
  'Tiền phòng của các lượt thuê theo giờ, chưa VAT.': {
    en: 'Room money of the hourly rentals, before VAT.',
    ko: '시간제 대여의 객실 요금으로, VAT를 제외한 금액입니다.',
  },
  'Ví dụ: 2 lượt thuê, mỗi lượt 150.000 ₫ thì được 300.000 ₫.': {
    en: 'Example: 2 rentals at 150,000 ₫ each gives 300,000 ₫.',
    ko: '예: 대여 2건이 각각 150,000 ₫이면 300,000 ₫입니다.',
  },
  'Số đêm phòng đã bán: mỗi phòng ở một đêm tính là 1 phòng-đêm.': {
    en: 'Room nights sold: each room staying one night counts as 1 room-night.',
    ko: '판매된 객실·박 수입니다. 객실 1실이 하룻밤 머물면 1객실·박입니다.',
  },
  'Ví dụ: 2 phòng ở 3 đêm là 6 phòng-đêm.': {
    en: 'Example: 2 rooms staying 3 nights is 6 room-nights.',
    ko: '예: 객실 2개가 3박이면 6객실·박입니다.',
  },
  'Tổng tiền phòng của các đêm khách đã ở, cộng cả thuê theo giờ; chưa trừ giảm giá, chưa VAT.': {
    en: 'Total room money of the nights guests stayed, hourly rentals included; before discounts and before VAT.',
    ko: '투숙객이 머문 밤의 객실 요금 합계로 시간제 대여를 포함하며, 할인 차감 전이고 VAT를 제외한 금액입니다.',
  },
  'Ví dụ: 3 đêm, mỗi đêm 500.000 ₫ thì tiền phòng là 1.500.000 ₫.': {
    en: 'Example: 3 nights at 500,000 ₫ each makes room money 1,500,000 ₫.',
    ko: '예: 하룻밤 500,000 ₫씩 3박이면 객실 요금은 1,500,000 ₫입니다.',
  },
  'Tiền phòng, dịch vụ, phụ thu và phí sau khi trừ giảm giá, chưa VAT; không phải tiền đã thu.': {
    en: 'Room money, services, surcharges and fees after discounts, before VAT; not money collected.',
    ko: '할인을 뺀 객실 요금·서비스·추가 요금·수수료의 합계로 VAT를 제외하며, 실제 수금액이 아닙니다.',
  },
  'Ví dụ: tiền phòng 5.000.000 ₫, giảm giá 1.000.000 ₫, dịch vụ 2.000.000 ₫ thì doanh thu là 6.000.000 ₫.': {
    en: 'Example: room money 5,000,000 ₫, discount 1,000,000 ₫, services 2,000,000 ₫ gives revenue of 6,000,000 ₫.',
    ko: '예: 객실 요금 5,000,000 ₫, 할인 1,000,000 ₫, 서비스 2,000,000 ₫이면 매출은 6,000,000 ₫입니다.',
  },
  'Tiền dịch vụ khách đã dùng, tính vào ngày phát sinh, chưa VAT.': {
    en: 'Service money guests used, counted on the day it arose, before VAT.',
    ko: '투숙객이 이용한 서비스 금액으로, 발생한 날에 반영하며 VAT를 제외합니다.',
  },
  'Ví dụ: 2 chai nước 20.000 ₫ và 1 bữa sáng 150.000 ₫ thì dịch vụ là 190.000 ₫.': {
    en: 'Example: 2 bottles of water at 20,000 ₫ and a breakfast at 150,000 ₫ gives services of 190,000 ₫.',
    ko: '예: 물 2병(각 20,000 ₫)과 조식 150,000 ₫이면 서비스는 190,000 ₫입니다.',
  },
  'Các khoản phụ thu thêm vào đặt phòng (ví dụ nhận phòng sớm), tính vào ngày ghi, chưa VAT.': {
    en: 'Surcharges added to a booking (for example early check-in), counted on the day posted, before VAT.',
    ko: '예약에 추가된 추가 요금(예: 이른 체크인)으로, 기록한 날에 반영하며 VAT를 제외합니다.',
  },
  'Ví dụ: nhận phòng sớm 100.000 ₫ và thêm giường 150.000 ₫ thì phụ thu là 250.000 ₫.': {
    en: 'Example: early check-in 100,000 ₫ and an extra bed 150,000 ₫ gives surcharges of 250,000 ₫.',
    ko: '예: 이른 체크인 100,000 ₫와 엑스트라 침대 150,000 ₫이면 추가 요금은 250,000 ₫입니다.',
  },
  'Phần giảm giá của các đêm khách ở; hiện số dương nhưng được trừ đi khi tính Doanh thu.': {
    en: 'Discount on the nights guests stayed; shown as a positive number but subtracted when Revenue is worked out.',
    ko: '투숙한 밤에 적용된 할인으로, 양수로 표시되지만 매출을 계산할 때 차감됩니다.',
  },
  'Ví dụ: tiền phòng 5.000.000 ₫, giảm giá 1.000.000 ₫ thì còn 4.000.000 ₫.': {
    en: 'Example: room money 5,000,000 ₫ with a 1,000,000 ₫ discount leaves 4,000,000 ₫.',
    ko: '예: 객실 요금 5,000,000 ₫에서 1,000,000 ₫ 할인하면 4,000,000 ₫가 남습니다.',
  },
  'Các khoản cộng hoặc trừ tay trên chi phí của khách, tính vào ngày thao tác; có thể âm.': {
    en: "Amounts added or taken off by hand on the guest's charges, counted on the day of the change; may be negative.",
    ko: '투숙객 비용에 수동으로 더하거나 뺀 금액으로, 처리한 날에 반영하며 음수일 수 있습니다.',
  },
  'Ví dụ: trừ bớt 50.000 ₫ cho khách thì điều chỉnh là -50.000 ₫.': {
    en: 'Example: taking 50,000 ₫ off a guest makes the adjustment -50,000 ₫.',
    ko: '예: 투숙객에게서 50,000 ₫를 빼면 조정은 -50,000 ₫입니다.',
  },
  'Phí giữ lại khi khách hủy hoặc không đến, đã trừ phần được miễn; không có VAT.': {
    en: 'Fee kept when a guest cancels or does not show up, after waivers; has no VAT.',
    ko: '투숙객이 취소하거나 나타나지 않을 때 받는 수수료로, 면제분을 뺀 금액이며 VAT가 없습니다.',
  },
  'Ví dụ: thu phí hủy 300.000 ₫, sau đó miễn 100.000 ₫ thì còn 200.000 ₫.': {
    en: 'Example: a cancellation fee of 300,000 ₫ with 100,000 ₫ waived leaves 200,000 ₫.',
    ko: '예: 취소 수수료 300,000 ₫ 중 100,000 ₫를 면제하면 200,000 ₫가 남습니다.',
  },
  'VAT tính trên các khoản bán trong kỳ, tách riêng và chưa nằm trong tiền bán.': {
    en: 'VAT on the sales of the period, shown separately and not included in the sales amount.',
    ko: '해당 기간 판매분에 대한 VAT로, 별도로 표시하며 판매 금액에는 포함되지 않습니다.',
  },
  'Ví dụ: doanh thu 1.000.000 ₫ chịu VAT 10% thì VAT là 100.000 ₫.': {
    en: 'Example: revenue of 1,000,000 ₫ with 10% VAT gives VAT of 100,000 ₫.',
    ko: '예: 매출 1,000,000 ₫에 VAT 10%이면 VAT는 100,000 ₫입니다.',
  },
  'Số đặt phòng hoặc lưu trú có doanh thu hoặc phí trong kỳ, mỗi cái đếm một lần; không phải số khách.': {
    en: 'Bookings or stays with revenue or fees in the period, each counted once; not the number of guests.',
    ko: '해당 기간에 매출이나 수수료가 있는 예약 또는 투숙 수로, 각각 한 번만 세며 투숙객 수가 아닙니다.',
  },
  'Ví dụ: 1 đặt phòng gồm 3 phòng, ở 2 đêm vẫn chỉ tính là 1.': {
    en: 'Example: one booking of 3 rooms for 2 nights still counts as 1.',
    ko: '예: 객실 3개를 2박 예약해도 1건으로 셉니다.',
  },
  'Ví dụ: 1 đặt phòng ở 2 ngày tính 1 ở mỗi ngày nhưng chỉ 1 ở dòng Tổng.': {
    en: 'Example: one booking over 2 days counts 1 on each day but only 1 on the Total row.',
    ko: '예: 이틀에 걸친 예약 1건은 하루마다 1로 세지만 합계 행에서는 1입니다.',
  },
  'Số lượng món đã phục vụ trong kỳ.': {
    en: 'Number of items served in the period.',
    ko: '해당 기간에 제공한 품목 수량입니다.',
  },
  'Ví dụ: bán 5 chai nước thì Số lượng là 5.': {
    en: 'Example: selling 5 bottles of water makes the quantity 5.',
    ko: '예: 물 5병을 판매하면 수량은 5입니다.',
  },
  'Tiền các món đã phục vụ trong kỳ (chưa VAT), lấy từ đơn dịch vụ của mọi khách nên có thể khác cột Dịch vụ của báo cáo doanh thu.':
    {
      en: "Money for the items served in the period (before VAT), taken from every guest's service orders, so it can differ from the Services column of the revenue reports.",
      ko: '해당 기간에 제공한 품목의 금액(VAT 제외)으로, 모든 투숙객의 서비스 주문에서 가져오므로 매출 보고서의 서비스 열과 다를 수 있습니다.',
    },
  'Ví dụ: 5 chai nước, mỗi chai 20.000 ₫ thì được 100.000 ₫.': {
    en: 'Example: 5 bottles of water at 20,000 ₫ each gives 100,000 ₫.',
    ko: '예: 물 5병이 각 20,000 ₫이면 100,000 ₫입니다.',
  },
  'Số lượng còn lại vào cuối ngày cuối của khoảng đã chọn.': {
    en: 'Quantity left at the end of the last day of the chosen range.',
    ko: '선택한 기간의 마지막 날이 끝날 때 남은 수량입니다.',
  },
  'Ví dụ: đầu kỳ 10 chai, nhập 5, xuất 3 thì tồn cuối kỳ là 12.': {
    en: 'Example: 10 bottles at the start, 5 received and 3 issued leaves 12.',
    ko: '예: 시작 10병에 입고 5병, 출고 3병이면 기말 재고는 12병입니다.',
  },
  'Số lượng nhập kho trong kỳ theo các phiếu đã ghi sổ.': {
    en: 'Quantity received into stock in the period, from posted receipts.',
    ko: '기록된 입고 전표 기준으로 해당 기간에 입고된 수량입니다.',
  },
  'Ví dụ: hai phiếu nhập 10 và 5 chai thì Nhập là 15.': {
    en: 'Example: two receipts of 10 and 5 bottles make Received 15.',
    ko: '예: 입고 전표 두 장(10병, 5병)이면 입고는 15입니다.',
  },
  'Số lượng xuất kho trong kỳ, gồm cả hàng dùng cho đơn dịch vụ.': {
    en: 'Quantity taken out of stock in the period, including goods used for service orders.',
    ko: '해당 기간에 출고된 수량으로, 서비스 주문에 사용한 물품을 포함합니다.',
  },
  'Ví dụ: xuất 3 chai theo phiếu và 2 chai cho đơn dịch vụ thì Xuất là 5.': {
    en: 'Example: 3 bottles issued on a document and 2 for service orders make Issued 5.',
    ko: '예: 전표로 3병, 서비스 주문으로 2병을 출고하면 출고는 5입니다.',
  },
  'Tồn cuối kỳ nhân với giá của lần nhập gần nhất; mặt hàng chưa từng nhập hiện 0.': {
    en: 'End-of-period stock times the price of the latest receipt; an item never received shows 0.',
    ko: '기말 재고에 가장 최근 입고 가격을 곱한 값이며, 입고된 적 없는 품목은 0으로 표시됩니다.',
  },
  'Ví dụ: tồn 12 chai, lần nhập gần nhất 10.000 ₫ một chai thì giá trị tồn là 120.000 ₫.': {
    en: 'Example: 12 bottles left and the latest receipt at 10,000 ₫ a bottle gives a stock value of 120,000 ₫.',
    ko: '예: 12병이 남고 최근 입고가가 병당 10,000 ₫이면 재고 가치는 120,000 ₫입니다.',
  },
  'Số lần khách này đã thật sự nhận phòng (đang ở hoặc đã trả phòng).': {
    en: 'Number of times this guest actually checked in (in house or checked out).',
    ko: '이 투숙객이 실제로 체크인한 횟수입니다(투숙 중 또는 퇴실 완료).',
  },
  'Ví dụ: đặt 3 lần, nhận phòng 2 lần thì hiện 2.': {
    en: 'Example: 3 bookings made, 2 checked in, shows 2.',
    ko: '예: 3번 예약해 2번 체크인했다면 2로 표시됩니다.',
  },
  'Tổng số đêm của các lần ở này, tính trọn cả hồ sơ, kể cả phần nằm ngoài khoảng ngày đã chọn.': {
    en: 'Total nights of these stays, counted for the whole booking, including nights outside the chosen dates.',
    ko: '이 투숙들의 총 박 수로, 선택한 기간 밖의 밤을 포함해 예약 전체를 기준으로 셉니다.',
  },
  'Ví dụ: một lần ở 3 đêm mà 1 đêm nằm ngoài khoảng ngày vẫn tính đủ 3.': {
    en: 'Example: a 3-night stay with 1 night outside the dates still counts all 3.',
    ko: '예: 3박 중 1박이 선택한 기간 밖이어도 3박 모두 셉니다.',
  },
  'Doanh thu của mọi đặt phòng của khách này trong kỳ, kể cả phí hủy hoặc không đến; chưa VAT.': {
    en: "Revenue of all this guest's bookings in the period, cancellation and no-show fees included; before VAT.",
    ko: '이 투숙객의 모든 예약이 해당 기간에 낸 매출로, 취소·노쇼 수수료를 포함하며 VAT를 제외합니다.',
  },
  'Ví dụ: hai đặt phòng 3.000.000 ₫ và 1.500.000 ₫ thì doanh thu là 4.500.000 ₫.': {
    en: 'Example: two bookings of 3,000,000 ₫ and 1,500,000 ₫ give revenue of 4,500,000 ₫.',
    ko: '예: 예약 두 건이 3,000,000 ₫와 1,500,000 ₫이면 매출은 4,500,000 ₫입니다.',
  },
  'Phải thu là tiền người khác còn nợ bạn; phải trả là tiền bạn còn nợ.': {
    en: 'Receivable is money others still owe you; payable is money you still owe.',
    ko: '미수금은 다른 사람이 아직 갚지 않은 돈이고, 미지급금은 내가 아직 갚지 않은 돈입니다.',
  },
  'Ví dụ: khách nợ 500.000 ₫ là Phải thu; nợ nhà cung cấp 2.000.000 ₫ là Phải trả.': {
    en: 'Example: a guest owing 500,000 ₫ is a receivable; 2,000,000 ₫ owed to a supplier is a payable.',
    ko: '예: 투숙객이 갚을 500,000 ₫는 미수금, 공급업체에 줄 2,000,000 ₫는 미지급금입니다.',
  },
  'Số tiền nợ lúc phát sinh.': {
    en: 'The amount owed when the debt arose.',
    ko: '채무가 생겼을 때의 금액입니다.',
  },
  'Ví dụ: ghi nợ 1.000.000 ₫ thì Tổng là 1.000.000 ₫.': {
    en: 'Example: a debt of 1,000,000 ₫ makes Total 1,000,000 ₫.',
    ko: '예: 1,000,000 ₫를 외상으로 처리하면 합계는 1,000,000 ₫입니다.',
  },
  'Phần đã thanh toán.': {
    en: 'The part already paid.',
    ko: '이미 지불한 부분입니다.',
  },
  'Ví dụ: đã trả 400.000 ₫ trên khoản nợ 1.000.000 ₫.': {
    en: 'Example: 400,000 ₫ paid on a 1,000,000 ₫ debt.',
    ko: '예: 1,000,000 ₫ 채무 중 400,000 ₫를 지불했습니다.',
  },
  'Phần còn phải thu hoặc phải trả, bằng Tổng trừ Đã trả.': {
    en: 'The part still to be collected or paid: Total minus Paid.',
    ko: '아직 받거나 지불해야 할 금액으로, 합계에서 지불액을 뺀 값입니다.',
  },
  'Ví dụ: nợ 1.000.000 ₫, đã trả 400.000 ₫ thì còn lại 600.000 ₫.': {
    en: 'Example: a 1,000,000 ₫ debt with 400,000 ₫ paid leaves 600,000 ₫.',
    ko: '예: 1,000,000 ₫ 채무에서 400,000 ₫를 지불하면 600,000 ₫가 남습니다.',
  },
  'Khoản nợ đã quá hạn bao lâu so với hôm nay.': {
    en: 'How long the debt has been past due, compared with today.',
    ko: '오늘 기준으로 채무가 기한을 얼마나 넘겼는지 나타냅니다.',
  },
  'Ví dụ: hạn trả đã qua 20 ngày thì thuộc nhóm Quá hạn 1–30 ngày.': {
    en: 'Example: a due date 20 days ago falls in Overdue 1–30 days.',
    ko: '예: 기한이 20일 지났다면 1~30일 연체 그룹입니다.',
  },
  'Tiền mặt có sẵn trong két lúc mở ca.': {
    en: 'Cash in the drawer when the shift opened.',
    ko: '근무 시작 때 금고에 있던 현금입니다.',
  },
  'Ví dụ: mở ca với 2.000.000 ₫ thì Đầu ca là 2.000.000 ₫.': {
    en: 'Example: opening with 2,000,000 ₫ makes Opening cash 2,000,000 ₫.',
    ko: '예: 2,000,000 ₫로 근무를 시작하면 시작 현금은 2,000,000 ₫입니다.',
  },
  'Số tiền mặt lẽ ra phải có trong két khi đóng ca: Đầu ca cộng tiền thu, trừ tiền chi.': {
    en: 'Cash that should be in the drawer at close: opening cash plus cash in, minus cash out.',
    ko: '근무 종료 때 금고에 있어야 할 현금으로, 시작 현금에 입금을 더하고 출금을 뺀 값입니다.',
  },
  'Ví dụ: đầu ca 2.000.000 ₫, thu 3.000.000 ₫, chi 500.000 ₫ thì dự kiến 4.500.000 ₫.': {
    en: 'Example: opening 2,000,000 ₫, in 3,000,000 ₫, out 500,000 ₫ makes the expected cash 4,500,000 ₫.',
    ko: '예: 시작 2,000,000 ₫, 입금 3,000,000 ₫, 출금 500,000 ₫이면 예상 현금은 4,500,000 ₫입니다.',
  },
  'Số tiền mặt nhân viên đếm được trong két khi đóng ca.': {
    en: 'Cash the staff counted in the drawer at close.',
    ko: '근무 종료 때 직원이 금고에서 센 현금입니다.',
  },
  'Ví dụ: đếm được 4.400.000 ₫ thì Đếm thực tế là 4.400.000 ₫.': {
    en: 'Example: counting 4,400,000 ₫ makes Counted cash 4,400,000 ₫.',
    ko: '예: 4,400,000 ₫를 세었다면 실제 현금은 4,400,000 ₫입니다.',
  },
  'Đếm thực tế trừ Dự kiến: số âm là thiếu tiền, số dương là thừa tiền.': {
    en: 'Counted cash minus Expected: negative means cash is missing, positive means extra.',
    ko: '실제 현금에서 예상 현금을 뺀 값으로, 음수는 부족, 양수는 초과를 뜻합니다.',
  },
  'Ví dụ: dự kiến 4.500.000 ₫, đếm 4.400.000 ₫ thì chênh lệch là -100.000 ₫.': {
    en: 'Example: expected 4,500,000 ₫ and counted 4,400,000 ₫ gives a difference of -100,000 ₫.',
    ko: '예: 예상 4,500,000 ₫, 실제 4,400,000 ₫이면 차이는 -100,000 ₫입니다.',
  },
  'Số lần mã được áp dụng vào đặt phòng trong kỳ.': {
    en: 'Number of times the code was applied to a booking in the period.',
    ko: '해당 기간에 코드가 예약에 적용된 횟수입니다.',
  },
  'Ví dụ: mã được dùng cho 4 đặt phòng thì Số lần dùng là 4.': {
    en: 'Example: a code used on 4 bookings makes Uses 4.',
    ko: '예: 코드가 예약 4건에 쓰였다면 사용 횟수는 4입니다.',
  },
  'Tổng số tiền đã giảm nhờ mã này trong kỳ.': {
    en: 'Total money taken off thanks to this code in the period.',
    ko: '해당 기간에 이 코드로 할인된 금액의 합계입니다.',
  },
  'Ví dụ: 4 lần dùng, mỗi lần giảm 50.000 ₫ thì Tổng giảm là 200.000 ₫.': {
    en: 'Example: 4 uses at 50,000 ₫ off each makes Total discount 200,000 ₫.',
    ko: '예: 4번 사용에 각 50,000 ₫ 할인이면 총 할인은 200,000 ₫입니다.',
  },
  'Tiền hàng trên các hóa đơn điện tử đã phát hành trong kỳ, chưa VAT.': {
    en: 'Goods and services amount on the e-invoices issued in the period, before VAT.',
    ko: '해당 기간에 발행된 전자세금계산서의 공급가액으로, VAT를 제외한 금액입니다.',
  },
  'Ví dụ: hóa đơn bán 1.000.000 ₫ chưa VAT thì Trước thuế là 1.000.000 ₫.': {
    en: 'Example: an invoice for 1,000,000 ₫ before VAT makes Before tax 1,000,000 ₫.',
    ko: '예: VAT 전 1,000,000 ₫짜리 계산서이면 세전 금액은 1,000,000 ₫입니다.',
  },
  'Mức VAT ghi trên hóa đơn.': {
    en: 'The VAT rate written on the invoice.',
    ko: '계산서에 적힌 VAT 세율입니다.',
  },
  'Ví dụ: hóa đơn tính VAT 10% thì Thuế suất là 10%.': {
    en: 'Example: an invoice with 10% VAT shows a rate of 10%.',
    ko: '예: VAT 10%인 계산서의 세율은 10%입니다.',
  },
  'Số VAT ghi trên các hóa đơn điện tử đã phát hành trong kỳ.': {
    en: 'The VAT written on the e-invoices issued in the period.',
    ko: '해당 기간에 발행된 전자세금계산서에 적힌 VAT 금액입니다.',
  },
  'Ví dụ: tiền hàng 1.000.000 ₫, thuế suất 10% thì Tiền thuế là 100.000 ₫.': {
    en: 'Example: 1,000,000 ₫ at a 10% rate makes the tax amount 100,000 ₫.',
    ko: '예: 1,000,000 ₫에 세율 10%이면 세액은 100,000 ₫입니다.',
  },
  'Tiền hàng cộng VAT trên các hóa đơn điện tử đã phát hành trong kỳ.': {
    en: 'Goods amount plus VAT on the e-invoices issued in the period.',
    ko: '해당 기간에 발행된 전자세금계산서의 공급가액에 VAT를 더한 금액입니다.',
  },
  'Ví dụ: tiền hàng 1.000.000 ₫ cộng VAT 100.000 ₫ thì Tổng là 1.100.000 ₫.': {
    en: 'Example: 1,000,000 ₫ plus 100,000 ₫ VAT makes a total of 1,100,000 ₫.',
    ko: '예: 1,000,000 ₫에 VAT 100,000 ₫를 더하면 합계는 1,100,000 ₫입니다.',
  },
  'Số phòng theo tình trạng ngay lúc này, không đổi theo ngày bạn chọn.': {
    en: 'Rooms by their status right now; it does not change with the date you pick.',
    ko: '지금 이 순간의 객실 상태별 객실 수로, 선택한 날짜에 따라 바뀌지 않습니다.',
  },
  'Ví dụ: 20 phòng gồm 12 đang có khách, 5 sẵn sàng, 2 cần dọn dẹp, 1 bảo trì.': {
    en: 'Example: 20 rooms: 12 occupied, 5 ready, 2 need cleaning, 1 under maintenance.',
    ko: '예: 객실 20개: 투숙 12, 준비 완료 5, 청소 필요 2, 정비 1.',
  },
  'Doanh thu của từng ngày (hoặc tháng) trong khoảng đã chọn.': {
    en: 'Revenue of each day (or month) in the chosen range.',
    ko: '선택한 기간의 일별(또는 월별) 매출입니다.',
  },
  'Ví dụ: chọn 7 ngày thì có 7 điểm, mỗi điểm là doanh thu của một ngày.': {
    en: "Example: choosing 7 days gives 7 points, each one day's revenue.",
    ko: '예: 7일을 선택하면 점이 7개이며, 각 점은 하루의 매출입니다.',
  },
  'Công suất phòng của từng ngày trong khoảng đã chọn.': {
    en: 'Occupancy of each day in the chosen range.',
    ko: '선택한 기간의 일별 객실 가동률입니다.',
  },
  'Ví dụ: ngày bán 7 trong 10 phòng có thể bán thì điểm của ngày đó là 70%.': {
    en: 'Example: a day with 7 of 10 sellable rooms sold shows 70%.',
    ko: '예: 판매 가능한 객실 10개 중 7개가 팔린 날은 70%로 표시됩니다.',
  },
  'Xếp hạng theo số liệu đang xem; chỉ hiện 8 mục cao nhất, bảng bên dưới có đủ.': {
    en: 'Ranking by the figure being viewed; only the top 8 are shown, the table below has all of them.',
    ko: '보고 있는 수치 기준의 순위로, 상위 8개만 표시하며 아래 표에는 전체가 있습니다.',
  },
  'Ví dụ: có 12 nguồn thì biểu đồ chỉ hiện 8 nguồn cao nhất.': {
    en: 'Example: with 12 sources the chart shows only the top 8.',
    ko: '예: 출처가 12개면 차트에는 상위 8개만 표시됩니다.',
  },
  'Doanh thu của cả kỳ gồm những khoản nào; Giảm giá hiện số âm vì được trừ đi.': {
    en: 'What the revenue of the whole period is made of; Discount shows as a negative because it is subtracted.',
    ko: '해당 기간 전체 매출이 어떤 항목으로 이루어졌는지 보여 주며, 할인은 차감되므로 음수로 표시됩니다.',
  },
  'Ví dụ: tiền phòng 5.000.000 ₫, giảm giá -1.000.000 ₫ thì cộng lại còn 4.000.000 ₫.': {
    en: 'Example: room money 5,000,000 ₫ and discount -1,000,000 ₫ add up to 4,000,000 ₫.',
    ko: '예: 객실 요금 5,000,000 ₫와 할인 -1,000,000 ₫을 더하면 4,000,000 ₫입니다.',
  },
  'Số phòng đã đến giờ nhận phòng mà khách chưa nhận, tính ngay lúc này.': {
    en: 'Rooms whose check-in time has come but the guest has not checked in, right now.',
    ko: '체크인 시간이 되었지만 투숙객이 아직 체크인하지 않은 객실 수로, 지금 기준입니다.',
  },
  'Ví dụ: khách hẹn 14:00, đến 15:00 vẫn chưa nhận thì phòng đó được đếm.': {
    en: 'Example: a guest booked for 14:00 has not checked in by 15:00, so that room is counted.',
    ko: '예: 14:00 예약 투숙객이 15:00에도 체크인하지 않았다면 그 객실이 집계됩니다.',
  },
  'Số phòng có khách hẹn nhận phòng hôm nay nhưng chưa đến giờ nhận, tính ngay lúc này.': {
    en: 'Rooms with a guest due to check in today but whose check-in time has not come yet, right now.',
    ko: '오늘 체크인 예정이지만 아직 체크인 시간이 되지 않은 객실 수로, 지금 기준입니다.',
  },
  'Ví dụ: lúc 10:00, khách hẹn nhận phòng 14:00 thì phòng đó được đếm.': {
    en: 'Example: at 10:00 a guest is due at 14:00, so that room is counted.',
    ko: '예: 10:00에 투숙객이 14:00 체크인 예정이면 그 객실이 집계됩니다.',
  },
  'Số phòng có khách đang ở và sẽ trả phòng hôm nay, chưa đến giờ trả, tính ngay lúc này.': {
    en: 'Rooms with a guest in house who will check out today, before the check-out time, right now.',
    ko: '투숙 중이며 오늘 체크아웃 예정이고 아직 체크아웃 시간이 되지 않은 객실 수로, 지금 기준입니다.',
  },
  'Ví dụ: lúc 9:00, khách trả phòng lúc 12:00 thì phòng đó được đếm.': {
    en: 'Example: at 9:00 a guest checks out at 12:00, so that room is counted.',
    ko: '예: 9:00에 투숙객이 12:00 체크아웃 예정이면 그 객실이 집계됩니다.',
  },
  'Số phòng khách vẫn đang ở dù đã quá giờ trả phòng, tính ngay lúc này.': {
    en: 'Rooms where the guest is still in after the check-out time, right now.',
    ko: '체크아웃 시간이 지났는데도 투숙객이 머무는 객실 수로, 지금 기준입니다.',
  },
  'Ví dụ: giờ trả phòng 12:00, đến 13:00 khách vẫn ở thì phòng đó được đếm.': {
    en: 'Example: check-out is 12:00 and at 13:00 the guest is still there, so that room is counted.',
    ko: '예: 체크아웃이 12:00인데 13:00에도 투숙객이 있다면 그 객실이 집계됩니다.',
  },
  'Số việc buồng phòng chưa xong, kể cả việc đã có người nhận, tính ngay lúc này.': {
    en: 'Housekeeping tasks not finished, including ones someone has taken, right now.',
    ko: '아직 끝나지 않은 객실 관리 업무 수로, 담당자가 정해진 업무도 포함하며 지금 기준입니다.',
  },
  'Ví dụ: 3 việc chưa ai nhận và 2 việc đang làm thì hiện 5.': {
    en: 'Example: 3 tasks nobody took and 2 in progress shows 5.',
    ko: '예: 담당자가 없는 업무 3건과 진행 중인 업무 2건이면 5로 표시됩니다.',
  },
  'Số việc bảo trì chưa xong, kể cả việc đã có người nhận, tính ngay lúc này.': {
    en: 'Maintenance tasks not finished, including ones someone has taken, right now.',
    ko: '아직 끝나지 않은 정비 업무 수로, 담당자가 정해진 업무도 포함하며 지금 기준입니다.',
  },
  'Ví dụ: 1 việc chưa ai nhận và 1 việc đang sửa thì hiện 2.': {
    en: 'Example: 1 task nobody took and 1 being repaired shows 2.',
    ko: '예: 담당자가 없는 업무 1건과 수리 중인 업무 1건이면 2로 표시됩니다.',
  },
  'Số khoản nợ chưa trả hết, cả khoản khách nợ lẫn khoản bạn nợ nhà cung cấp; đếm khoản, không phải số tiền, tính ngay lúc này.':
    {
      en: 'Debts not fully paid, both what guests owe and what you owe suppliers; it counts debts, not money, right now.',
      ko: '아직 다 갚지 않은 채권·채무 건수로, 투숙객이 갚을 돈과 공급업체에 줄 돈을 모두 포함하며 금액이 아니라 건수이고 지금 기준입니다.',
    },
  'Ví dụ: 2 khoản khách nợ và 1 khoản nợ nhà cung cấp thì hiện 3; số tiền xem ở báo cáo Công nợ.': {
    en: 'Example: 2 debts owed by guests and 1 owed to a supplier shows 3; amounts are in the Debts report.',
    ko: '예: 투숙객 채권 2건과 공급업체 채무 1건이면 3으로 표시되며, 금액은 채권·채무 보고서에서 확인합니다.',
  },
  'Số mặt hàng tồn kho bằng hoặc dưới mức cảnh báo, tính đến cuối ngày đã chọn.': {
    en: 'Stock items at or below their warning level at the end of the chosen day.',
    ko: '선택한 날이 끝날 때 재고가 경고 수준 이하인 품목 수입니다.',
  },
  'Ví dụ: nước suối cảnh báo ở 10 chai, còn 8 chai thì được đếm.': {
    en: 'Example: water has a warning at 10 bottles and 8 are left, so it is counted.',
    ko: '예: 물의 경고 수준이 10병인데 8병이 남았다면 집계됩니다.',
  },
  'Phòng đang báo có khách nhưng hệ thống không thấy ai đang ở; chỉ kiểm tra cho hôm nay.': {
    en: 'Rooms marked as occupied while the system sees nobody staying; checked for today only.',
    ko: '투숙 중으로 표시되었지만 시스템상 머무는 사람이 없는 객실로, 오늘만 점검합니다.',
  },
  'Ví dụ: phòng 101 báo Đang có khách nhưng khách đã trả phòng từ sáng.': {
    en: 'Example: room 101 shows Occupied but the guest left this morning.',
    ko: '예: 101호가 투숙 중으로 표시되지만 투숙객은 오늘 아침 퇴실했습니다.',
  },
  'Phòng đang báo Sẵn sàng hoặc Cần dọn dẹp nhưng vẫn có khách đang ở; chỉ kiểm tra cho hôm nay.': {
    en: 'Rooms marked Ready or Needs cleaning while a guest is still staying; checked for today only.',
    ko: '준비 완료 또는 청소 필요로 표시되었지만 투숙객이 아직 머무는 객실로, 오늘만 점검합니다.',
  },
  'Ví dụ: phòng 202 báo Sẵn sàng nhưng khách chưa trả phòng.': {
    en: 'Example: room 202 shows Ready but the guest has not checked out.',
    ko: '예: 202호가 준비 완료로 표시되지만 투숙객이 아직 퇴실하지 않았습니다.',
  },
  'Việc buồng phòng chưa xong đã mở hơn 24 giờ tính đến lúc kiểm.': {
    en: 'Housekeeping tasks not finished that have been open for more than 24 hours at the time of the check.',
    ko: '점검 시점에 24시간이 넘도록 끝나지 않은 객실 관리 업무입니다.',
  },
  'Ví dụ: việc dọn phòng tạo tối qua mà chưa xong thì được đếm.': {
    en: 'Example: a cleaning task created last evening and still not done is counted.',
    ko: '예: 어젯밤에 만든 청소 업무가 아직 끝나지 않았다면 집계됩니다.',
  },
  'Số lưu trú đã quá giờ trả phòng mà khách chưa trả; đếm theo lưu trú, không đếm theo phòng.': {
    en: 'Stays past their check-out time whose guest has not checked out; counted per stay, not per room.',
    ko: '체크아웃 시간이 지났는데 투숙객이 퇴실하지 않은 투숙 수로, 객실이 아니라 투숙 단위로 집계합니다.',
  },
  'Ví dụ: một phòng có 2 lưu trú cùng quá giờ thì đếm 2.': {
    en: 'Example: a room with 2 stays both past check-out time counts 2.',
    ko: '예: 한 객실의 투숙 2건이 모두 체크아웃 시간을 넘기면 2로 집계됩니다.',
  },
  'Ca thu ngân của ngày trước ngày kiểm vẫn chưa đóng.': {
    en: 'A cash shift from before the audited day is still not closed.',
    ko: '점검일 이전 날짜의 현금 근무가 아직 마감되지 않았습니다.',
  },
  'Ví dụ: kiểm ngày 10/11 mà ca mở ngày 9/11 chưa đóng thì hiện 1.': {
    en: 'Example: auditing 10/11 while the shift opened on 9/11 is still open shows 1.',
    ko: '예: 11월 10일을 점검하는데 11월 9일에 연 근무가 마감되지 않았다면 1로 표시됩니다.',
  },
  'Hóa đơn điện tử gửi đi hơn 24 giờ mà chưa có kết quả.': {
    en: 'E-invoices sent more than 24 hours ago that still have no result.',
    ko: '발송한 지 24시간이 넘도록 결과가 없는 전자세금계산서입니다.',
  },
  'Ví dụ: hóa đơn gửi tối qua vẫn đang chờ thì được đếm.': {
    en: 'Example: an invoice sent last evening is still pending, so it is counted.',
    ko: '예: 어젯밤 발송한 계산서가 아직 대기 중이면 집계됩니다.',
  },
  'Khách còn ở dù giờ trả phòng dự kiến đã đến hoặc sẽ đến trước giờ chốt.': {
    en: 'Guests still in the room although their planned check-out time has come or comes before the cut-off time.',
    ko: '예정된 체크아웃 시간이 되었거나 마감 시각 전인데도 아직 객실에 머무는 투숙객입니다.',
  },
  'Ví dụ: khách trả phòng 12:00 nhưng chưa trả mà đã đến giờ chốt thì phải xử lý.': {
    en: 'Example: a guest due out at 12:00 has not left by the cut-off time, so it needs handling.',
    ko: '예: 12:00 체크아웃 예정 투숙객이 마감 시각까지 퇴실하지 않았다면 처리가 필요합니다.',
  },
  'Đặt phòng giữ chỗ đã hết hạn giữ, hoặc khách không đến đã quá hạn mà chưa được hủy hay đánh dấu không đến.': {
    en: 'Held bookings whose hold has expired, or no-shows past their time that were not cancelled or marked as no-show.',
    ko: '보류 기간이 만료된 예약, 또는 기한이 지났지만 취소나 노쇼 처리가 되지 않은 미도착 예약입니다.',
  },
  'Ví dụ: giữ chỗ hết hạn từ hôm qua mà chưa hủy thì hiện ở đây.': {
    en: 'Example: a hold that expired yesterday and was not cancelled shows up here.',
    ko: '예: 어제 만료된 보류 예약이 취소되지 않았다면 여기에 표시됩니다.',
  },
  'Còn ca thu ngân của ngày chốt hoặc trước đó chưa đóng.': {
    en: 'A cash shift of the closing day or earlier is still not closed.',
    ko: '마감하는 날 또는 그 이전의 현금 근무가 아직 마감되지 않았습니다.',
  },
  'Ví dụ: ca mở sáng nay chưa đóng thì cần đóng trước khi chốt ngày.': {
    en: 'Example: a shift opened this morning and not closed must be closed before the day is closed.',
    ko: '예: 오늘 아침 연 근무가 마감되지 않았다면 영업일 마감 전에 마감해야 합니다.',
  },
  'Trạng thái phòng không khớp với khách đang ở: phòng báo có khách mà không ai ở, hoặc báo trống mà vẫn có khách.': {
    en: 'Room status does not match the guests in house: a room shown occupied with nobody in it, or shown empty with a guest in it.',
    ko: '객실 상태가 투숙객과 맞지 않습니다. 투숙 중으로 표시됐지만 아무도 없거나, 비어 있다고 표시됐지만 투숙객이 있습니다.',
  },
  'Ví dụ: phòng 305 báo Sẵn sàng nhưng khách chưa trả phòng.': {
    en: 'Example: room 305 shows Ready but the guest has not checked out.',
    ko: '예: 305호가 준비 완료로 표시되지만 투숙객이 아직 퇴실하지 않았습니다.',
  },
};
