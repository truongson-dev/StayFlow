import { z } from 'zod';

// Source: backend inventory/adapter/inbound/web/response/InventoryResponses.kt and domain/model enums.
const moneySchema = z.number().int();
const instant = z.iso.datetime({ offset: true });
export const inventoryActorSchema = z.object({ type: z.string(), id: z.string() });
export const inventoryPageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), page: z.number().int(), size: z.number().int(), hasNext: z.boolean() });

export const itemTypeSchema = z.enum(['GOODS', 'SERVICE']);
export const itemGroupSchema = z.enum(['FNB', 'MINIBAR', 'SPA', 'LAUNDRY', 'TRANSPORT', 'OTHER']);
export const documentTypeSchema = z.enum(['IN', 'OUT', 'ADJUST', 'STOCKTAKE']);
export const documentStatusSchema = z.enum(['DRAFT', 'POSTED', 'VOID']);
/** Same finance `PaymentMethod` the cash book uses; a receipt paid on the spot records its cash line with it. */
export const documentPayMethodSchema = z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET']);
export const documentPaymentModeSchema = z.enum(['PAID', 'LATER']);
export const movementSourceSchema = z.enum(['DOCUMENT', 'DOCUMENT_VOID', 'SERVICE_ORDER', 'SERVICE_ORDER_REVERSAL']);

export const supplierSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  taxCode: z.string().nullable(),
  address: z.string().nullable(),
  note: z.string().nullable(),
  isActive: z.boolean(),
  /** Open payable owed to the supplier. */
  payable: moneySchema,
  createdAt: instant,
  updatedAt: instant,
});
export const catalogItemSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  type: itemTypeSchema,
  group: itemGroupSchema,
  unit: z.string(),
  price: moneySchema,
  hasVat: z.boolean(),
  stock: z.number().int(),
  lowThreshold: z.number().int(),
  low: z.boolean(),
  isActive: z.boolean(),
  createdAt: instant,
  updatedAt: instant,
});
export const documentLineSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  qty: z.number().int(),
  unitCost: moneySchema,
  lineTotal: moneySchema,
});
/** How a receipt is paid: `PAID` names its method, `LATER` its optional due date. A draft may hold none yet. */
export const documentPaymentSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('PAID'), method: documentPayMethodSchema, dueDate: z.null() }),
  z.object({ mode: z.literal('LATER'), method: z.null(), dueDate: z.iso.date().nullable() }),
]);
export const inventoryDocumentSchema = z.object({
  id: z.string(),
  code: z.string(),
  type: documentTypeSchema,
  status: documentStatusSchema,
  supplierId: z.string().nullable(),
  documentDate: z.iso.date(),
  /** Posting a `PAID` receipt writes its cash book line; a `LATER` one opens its payable (AP debt). */
  payment: documentPaymentSchema.nullable(),
  total: moneySchema,
  note: z.string().nullable(),
  voidReason: z.string().nullable(),
  lines: z.array(documentLineSchema),
  createdBy: inventoryActorSchema,
  postedBy: inventoryActorSchema.nullable(),
  voidedBy: inventoryActorSchema.nullable(),
  postedAt: instant.nullable(),
  voidedAt: instant.nullable(),
  createdAt: instant,
  updatedAt: instant,
});
export const stockMovementSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  source: movementSourceSchema,
  sourceId: z.string(),
  qtyDelta: z.number().int(),
  stockBefore: z.number().int(),
  stockAfter: z.number().int(),
  unitCost: moneySchema,
  note: z.string().nullable(),
  createdAt: instant,
});
export const supplierPageSchema = inventoryPageSchema(supplierSchema);
export const catalogItemPageSchema = inventoryPageSchema(catalogItemSchema);
export const inventoryDocumentPageSchema = inventoryPageSchema(inventoryDocumentSchema);
export const stockMovementPageSchema = inventoryPageSchema(stockMovementSchema);

export interface SupplierFilter {
  q?: string;
  active?: boolean;
}
export interface CatalogItemFilter {
  q?: string;
  type?: ItemType;
  group?: ItemGroup;
  low?: boolean;
}
export interface InventoryDocumentFilter {
  type?: DocumentType;
  status?: DocumentStatus;
}
export interface StockMovementFilter {
  itemId?: string;
  documentId?: string;
}

export type ItemType = z.infer<typeof itemTypeSchema>;
export type ItemGroup = z.infer<typeof itemGroupSchema>;
export type DocumentType = z.infer<typeof documentTypeSchema>;
export type DocumentStatus = z.infer<typeof documentStatusSchema>;
export type DocumentPayMethod = z.infer<typeof documentPayMethodSchema>;
export type DocumentPaymentMode = z.infer<typeof documentPaymentModeSchema>;
export type DocumentPayment = z.infer<typeof documentPaymentSchema>;
export type MovementSource = z.infer<typeof movementSourceSchema>;
export type Supplier = z.infer<typeof supplierSchema>;
export type CatalogItem = z.infer<typeof catalogItemSchema>;
/** Dashboard low-stock drilldown keeps only active GOODS; the server's low flag owns the threshold calculation. */
export const isActiveLowStockItem = (item: Pick<CatalogItem, 'type' | 'isActive' | 'low'>) =>
  item.type === 'GOODS' && item.isActive && item.low;
export type DocumentLine = z.infer<typeof documentLineSchema>;
export type InventoryDocument = z.infer<typeof inventoryDocumentSchema>;
export type StockMovement = z.infer<typeof stockMovementSchema>;

/** Quantity a line may carry per document type: receipts and issues move stock, adjustments are signed. */
export const acceptsQuantity = (type: DocumentType, qty: number) =>
  Number.isInteger(qty) && (type === 'IN' || type === 'OUT' ? qty > 0 : type === 'ADJUST' ? qty !== 0 : qty >= 0);

/** Document value as the backend totals it: `Σ |qty| × unitCost`, a missing cost counting 0. */
export const documentTotal = (lines: readonly { qty: number; unitCost?: number | null }[]) =>
  lines.reduce((sum, line) => sum + Math.abs(line.qty) * (line.unitCost ?? 0), 0);
