import { developmentPreviewId } from './index';

export type DevelopmentPreviewTask = {
  id: string;
  accommodationId: string;
  roomId: string | null;
  reservationId: string | null;
  category: 'house-keeping' | 'supplies' | 'serving' | 'maintenance' | 'complaint' | 'emergency' | 'other';
  content: string;
  status:
    | 'broadcasted'
    | 'claimed'
    | 'escalated_to_reception'
    | 'force_assigned'
    | 'completed'
    | 'cancelled_by_guest'
    | 'cancelled_by_reception';
  createdByStaffId: string | null;
  origin: string;
  ownerStaffId: string | null;
  canClaim: boolean;
  guestName?: string | null;
  createdAt: string;
  updatedAt: string;
  lastEditedAt?: string | null;
  lastEditedByStaffId?: string | null;
  processingStartedAt?: string | null;
  processingReminderAt?: string | null;
  processingDeadlineAt?: string | null;
  processingRemindedAt?: string | null;
  processingEscalatedAt?: string | null;
  waitingSlaAnchor?: string | null;
  deferredUntil?: string | null;
  stayoverHousekeeping?: boolean;
};

/**
 * Realistic peak season tasks for hotel manager testing:
 * High room turnover, urgent checkout cleaning, maintenance incidents, and guest requests.
 */
export function developmentTasks(
  accommodationId: string,
  now: Date = new Date(),
  staffId: string | null = null,
): DevelopmentPreviewTask[] {
  const currentStaff = staffId ?? developmentPreviewId('staff-lan');
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();

  return [
    {
      id: developmentPreviewId('task-hk-1'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'house-keeping',
      content: 'Dọn phòng trả P.302 (Đoàn VIP nhận phòng sớm lúc 14:00)',
      status: 'escalated_to_reception',
      createdByStaffId: developmentPreviewId('staff-lan'),
      origin: 'CHECKOUT_INSPECTION',
      ownerStaffId: null,
      canClaim: true,
      guestName: 'Nguyễn Hoàng Nam',
      createdAt: minutesAgo(45),
      updatedAt: minutesAgo(10),
    },
    {
      id: developmentPreviewId('task-hk-2'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'house-keeping',
      content: 'Dọn phòng lưu trú P.205 (Khách yêu cầu thay toàn bộ drap & vỏ gối)',
      status: 'claimed',
      createdByStaffId: null,
      origin: 'GUEST_REQUEST',
      ownerStaffId: developmentPreviewId('staff-lan'),
      canClaim: false,
      guestName: 'Trần Thị Mai',
      stayoverHousekeeping: true,
      createdAt: minutesAgo(30),
      updatedAt: minutesAgo(15),
    },
    {
      id: developmentPreviewId('task-hk-3'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'house-keeping',
      content: 'Dọn phòng trả P.104 (Khách đoàn vừa trả phòng)',
      status: 'broadcasted',
      createdByStaffId: developmentPreviewId('staff-minh'),
      origin: 'CHECKOUT_INSPECTION',
      ownerStaffId: null,
      canClaim: true,
      guestName: 'Lê Quốc Huy',
      createdAt: minutesAgo(20),
      updatedAt: minutesAgo(20),
    },
    {
      id: developmentPreviewId('task-hk-4'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'house-keeping',
      content: 'Tổng vệ sinh căn hộ Suite P.305 đón khách gia đình lưu trú dài ngày',
      status: 'force_assigned',
      createdByStaffId: developmentPreviewId('staff-manager'),
      origin: 'INTERNAL',
      ownerStaffId: developmentPreviewId('staff-thao'),
      canClaim: false,
      guestName: null,
      createdAt: minutesAgo(60),
      updatedAt: minutesAgo(25),
    },
    {
      id: developmentPreviewId('task-hk-5'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'house-keeping',
      content: 'Dọn phòng trả P.201 (Khách trả phòng muộn)',
      status: 'broadcasted',
      createdByStaffId: null,
      origin: 'CHECKOUT_INSPECTION',
      ownerStaffId: null,
      canClaim: true,
      guestName: null,
      createdAt: minutesAgo(15),
      updatedAt: minutesAgo(15),
    },
    {
      id: developmentPreviewId('task-mt-1'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'maintenance',
      content: 'Điều hòa P.203 kêu to & không mát sâu, khách phàn nàn',
      status: 'escalated_to_reception',
      createdByStaffId: null,
      origin: 'GUEST_REQUEST',
      ownerStaffId: null,
      canClaim: true,
      guestName: 'Vũ Anh Dũng',
      createdAt: minutesAgo(50),
      updatedAt: minutesAgo(12),
    },
    {
      id: developmentPreviewId('task-mt-2'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'maintenance',
      content: 'Thay pin khóa từ cửa chính P.102 (Báo đèn đỏ pin yếu)',
      status: 'broadcasted',
      createdByStaffId: developmentPreviewId('staff-minh'),
      origin: 'INTERNAL',
      ownerStaffId: null,
      canClaim: true,
      guestName: null,
      createdAt: minutesAgo(35),
      updatedAt: minutesAgo(35),
    },
    {
      id: developmentPreviewId('task-sp-1'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'supplies',
      content: 'Kê thêm 01 Extra Bed & 02 chăn ấm phòng P.304',
      status: 'broadcasted',
      createdByStaffId: developmentPreviewId('staff-reception'),
      origin: 'RECEPTION_REQUEST',
      ownerStaffId: null,
      canClaim: true,
      guestName: 'Phạm Hồng Thái',
      createdAt: minutesAgo(25),
      updatedAt: minutesAgo(25),
    },
    {
      id: developmentPreviewId('task-sp-2'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'supplies',
      content: 'Bổ sung 04 khăn tắm lớn & set trà cà phê cao cấp P.206',
      status: 'claimed',
      createdByStaffId: null,
      origin: 'GUEST_REQUEST',
      ownerStaffId: currentStaff,
      canClaim: false,
      guestName: 'Hoàng Minh Châu',
      createdAt: minutesAgo(18),
      updatedAt: minutesAgo(8),
    },
    {
      id: developmentPreviewId('task-sv-1'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'serving',
      content: 'Hỗ trợ hành lý đoàn 12 khách check-in lên tầng 2 & tầng 3',
      status: 'escalated_to_reception',
      createdByStaffId: developmentPreviewId('staff-reception'),
      origin: 'RECEPTION_REQUEST',
      ownerStaffId: null,
      canClaim: true,
      guestName: 'Đoàn Khách Vietravel',
      createdAt: minutesAgo(10),
      updatedAt: minutesAgo(5),
    },
    {
      id: developmentPreviewId('task-sv-2'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'serving',
      content: 'Giao nước suối & hỗ trợ mượn bàn ủi hơi nước P.105',
      status: 'claimed',
      createdByStaffId: null,
      origin: 'GUEST_REQUEST',
      ownerStaffId: developmentPreviewId('staff-thao'),
      canClaim: false,
      guestName: 'Ngô Hải Yến',
      createdAt: minutesAgo(22),
      updatedAt: minutesAgo(12),
    },
    {
      id: developmentPreviewId('task-cp-1'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'complaint',
      content: 'Khách P.202 phản ánh tiếng ồn từ phòng lân cận lúc nghỉ trưa',
      status: 'escalated_to_reception',
      createdByStaffId: null,
      origin: 'GUEST_REQUEST',
      ownerStaffId: null,
      canClaim: true,
      guestName: 'Đỗ Thu Trang',
      createdAt: minutesAgo(40),
      updatedAt: minutesAgo(5),
    },
    {
      id: developmentPreviewId('task-done-1'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'house-keeping',
      content: 'Dọn phòng trả P.101 hoàn tất đón khách',
      status: 'completed',
      createdByStaffId: null,
      origin: 'CHECKOUT_INSPECTION',
      ownerStaffId: currentStaff,
      canClaim: false,
      guestName: null,
      createdAt: minutesAgo(180),
      updatedAt: minutesAgo(60),
    },
    {
      id: developmentPreviewId('task-done-2'),
      accommodationId,
      roomId: null,
      reservationId: null,
      category: 'supplies',
      content: 'Lắp nôi em bé tại phòng P.301',
      status: 'completed',
      createdByStaffId: null,
      origin: 'GUEST_REQUEST',
      ownerStaffId: developmentPreviewId('staff-thao'),
      canClaim: false,
      guestName: null,
      createdAt: minutesAgo(240),
      updatedAt: minutesAgo(90),
    },
  ];
}
