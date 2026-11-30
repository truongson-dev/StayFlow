package com.diid.stayflow.dataimport.domain.model

/** One row read into the values its sheet means; a null value was left blank. */
sealed interface ImportRecord {
    val row: ImportRow
    val sheet: ImportSheet get() = row.sheet
    val number: Int get() = row.number
}

data class FloorRecord(
    override val row: ImportRow,
    val code: String,
    val name: String,
    val order: Int?,
) : ImportRecord

data class RoomTypeRecord(
    override val row: ImportRow,
    val code: String,
    val name: String,
    val standardAdult: Int?,
    val standardChildren: Int?,
    val maxAdult: Int?,
    val maxChildren: Int?,
    val priceDay: Long?,
    val priceFirstHour: Long?,
    val priceExtraHour: Long?,
    val priceOvernight: Long?,
) : ImportRecord {
    private val prices get() = listOf(priceDay, priceFirstHour, priceExtraHour, priceOvernight)

    val hasAnyPrice get() = prices.any { it != null }
    val hasAllPrices get() = prices.all { it != null }
}

data class RoomRecord(
    override val row: ImportRow,
    val code: String,
    val name: String?,
    /** Code, or else name, of the room type. */
    val roomType: String?,
    /** Code, or else name, of the floor. */
    val floor: String?,
) : ImportRecord

data class ItemRecord(
    override val row: ImportRow,
    val code: String?,
    val name: String,
    /** `GOODS` or `SERVICE`. */
    val type: String?,
    /** One of `FNB`, `MINIBAR`, `SPA`, `LAUNDRY`, `TRANSPORT`, `OTHER`. */
    val group: String?,
    val unit: String?,
    val price: Long?,
    val hasVat: Boolean?,
    val lowThreshold: Int?,
) : ImportRecord

data class SupplierRecord(
    override val row: ImportRow,
    val code: String?,
    val name: String,
    val phone: String?,
    val email: String?,
    val taxCode: String?,
    val address: String?,
    val note: String?,
) : ImportRecord
