/*
 * The PMS products a hotel picks from when DiAgent gets to know its PMS. A product's login address is data, set
 * only where it is known: DiAgent opens it on request ("Mở PMS giúp tôi"). A product without one (or "another PMS")
 * is connected from the tab where the person opened and signed into the PMS themselves.
 */
export type PmsProductId = 'KIOTVIET' | 'KHACH_SAN_SO' | 'OTHER';
export type PmsProduct = { id: PmsProductId; name: string; loginUrl?: string };

export const PMS_PRODUCTS: readonly PmsProduct[] = [
  { id: 'KIOTVIET', name: 'KiotViet Khách sạn', loginUrl: 'https://hotel.kiotviet.vn/login' },
  { id: 'KHACH_SAN_SO', name: 'Khách Sạn Số' },
  { id: 'OTHER', name: 'PMS khác' },
];

/** The product whose login address is on `origin`, when one is known. */
export function pmsProductAt(origin: string): PmsProduct | undefined {
  return PMS_PRODUCTS.find((product) => product.loginUrl && new URL(product.loginUrl).origin === origin);
}
