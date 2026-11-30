import {
  ProductCommunication,
  ProductContact,
  ProductContents,
  ProductCover,
  ProductFrontDesk,
  ProductGuest,
  ProductIntelligence,
  ProductOperations,
  ProductOverview,
  ProductOwner,
  ProductPlatform,
  ProductPms,
  ProductStaff,
  ProductStay,
  ProductSurfaces,
  ProductTasks,
} from './product-pages.tsx';

export const PAGES = [
  { n: 1, title: 'Bìa — StayFlow', Component: ProductCover },
  { n: 2, title: 'Nội dung', Component: ProductContents },
  { n: 3, title: 'StayFlow là gì', Component: ProductOverview },
  { n: 4, title: 'Bốn điểm chạm', Component: ProductSurfaces },
  { n: 5, title: 'Hành trình khách lưu trú', Component: ProductGuest },
  { n: 6, title: 'Tiện ích lễ tân', Component: ProductFrontDesk },
  { n: 7, title: 'Nhận và trả phòng', Component: ProductStay },
  { n: 8, title: 'Ứng dụng nhân viên', Component: ProductStaff },
  { n: 9, title: 'Điều phối công việc', Component: ProductTasks },
  { n: 10, title: 'Kênh liên lạc và thông báo', Component: ProductCommunication },
  { n: 11, title: 'Console chủ khách sạn', Component: ProductOwner },
  { n: 12, title: 'PMS StayFlow', Component: ProductPms },
  { n: 13, title: 'Tài chính và vận hành', Component: ProductOperations },
  { n: 14, title: 'Dữ liệu quy trình với DiFlow', Component: ProductIntelligence },
  { n: 15, title: 'Tích hợp, bảo mật và triển khai', Component: ProductPlatform },
  { n: 16, title: 'Liên hệ', Component: ProductContact },
];

export const TOTAL = PAGES.length;
