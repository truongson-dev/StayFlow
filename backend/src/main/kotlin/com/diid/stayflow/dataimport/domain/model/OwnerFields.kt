package com.diid.stayflow.dataimport.domain.model

/**
 * The column behind a field name that Property, Pricing or Inventory reports in a refusal, so the owner is shown the
 * cell to fix. A field with no matching column is simply not named.
 */
object OwnerFields {
    private val columns: Map<ImportSheet, Map<String, ImportColumn>> =
        mapOf(
            ImportSheet.FLOORS to
                mapOf("code" to ImportColumn.FLOOR_CODE, "name" to ImportColumn.FLOOR_NAME, "sortorder" to ImportColumn.FLOOR_ORDER),
            ImportSheet.ROOM_TYPES to
                mapOf(
                    "code" to ImportColumn.ROOM_TYPE_CODE,
                    "name" to ImportColumn.ROOM_TYPE_NAME,
                    "standardadult" to ImportColumn.STANDARD_ADULT,
                    "standardchildren" to ImportColumn.STANDARD_CHILDREN,
                    "maxadult" to ImportColumn.MAX_ADULT,
                    "maxchildren" to ImportColumn.MAX_CHILDREN,
                    "priceday" to ImportColumn.PRICE_DAY,
                    "pricefirsthour" to ImportColumn.PRICE_FIRST_HOUR,
                    "priceextrahour" to ImportColumn.PRICE_EXTRA_HOUR,
                    "priceovernight" to ImportColumn.PRICE_OVERNIGHT,
                ),
            ImportSheet.ROOMS to
                mapOf(
                    "code" to ImportColumn.ROOM_CODE,
                    "name" to ImportColumn.ROOM_NAME,
                    "roomtypeid" to ImportColumn.ROOM_ROOM_TYPE,
                    "floorid" to ImportColumn.ROOM_FLOOR,
                ),
            ImportSheet.ITEMS to
                mapOf(
                    "name" to ImportColumn.ITEM_NAME,
                    "type" to ImportColumn.ITEM_TYPE,
                    "group" to ImportColumn.ITEM_GROUP,
                    "unit" to ImportColumn.ITEM_UNIT,
                    "price" to ImportColumn.ITEM_PRICE,
                    "hasvat" to ImportColumn.ITEM_VAT,
                    "lowthreshold" to ImportColumn.ITEM_LOW_THRESHOLD,
                ),
            ImportSheet.SUPPLIERS to
                mapOf(
                    "name" to ImportColumn.SUPPLIER_NAME,
                    "phone" to ImportColumn.SUPPLIER_PHONE,
                    "email" to ImportColumn.SUPPLIER_EMAIL,
                    "taxcode" to ImportColumn.SUPPLIER_TAX_CODE,
                    "address" to ImportColumn.SUPPLIER_ADDRESS,
                    "note" to ImportColumn.SUPPLIER_NOTE,
                ),
        )

    /** [field] may be a path such as `details.sortOrder`; only its last part names the value. */
    fun columnOf(
        sheet: ImportSheet,
        field: String?,
    ): ImportColumn? = field?.substringAfterLast('.')?.lowercase()?.let { columns[sheet]?.get(it) }
}
