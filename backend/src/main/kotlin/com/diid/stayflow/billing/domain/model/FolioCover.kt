package com.diid.stayflow.billing.domain.model

import com.diid.stayflow.billing.domain.exception.invalidField

/**
 * What a money event is for. STAY is what the room itself costs: room charges, early and late surcharges, the room
 * discount and money kept on a cancellation. SERVICE is what the room consumed: services and extras.
 */
enum class MoneyKind {
    STAY,
    SERVICE,
    ;

    companion object {
        /** A manual line (ADJUSTMENT) has no kind of its own: it takes the kind its folio covers the room for. */
        fun of(type: ChargeType): MoneyKind? =
            when (type) {
                ChargeType.SERVICE, ChargeType.EXTRA -> SERVICE
                ChargeType.ADJUSTMENT -> null
                else -> STAY
            }
    }
}

/** One folio covers one room for one kind of money. A folio is the set of covers it holds. */
data class FolioReservation(
    val accommodationId: String,
    val folioId: String,
    val reservationId: String,
    val kind: MoneyKind,
)

/** How a group pays, chosen once. Never stored: it is read back from the folios by [of]. */
enum class PaymentMode {
    /** "Trả chung - toàn phần": every room on one folio. */
    SHARED_ALL,

    /** "Trả riêng": one folio per room. */
    SEPARATE,

    /** "Trả chung - lưu trú": one shared folio for STAY money and one folio per room for SERVICE money. */
    SHARED_STAY,
    ;

    companion object {
        fun parse(value: String): PaymentMode =
            entries.firstOrNull { it.name == value } ?: invalidField("paymentMode", "Unknown payment mode")

        /** Only a room with two folios makes [SHARED_STAY]; a lone folio, whatever it covers, is [SHARED_ALL]. */
        fun of(covers: List<FolioReservation>): PaymentMode =
            when {
                covers.groupBy { it.reservationId }.values.any { room -> room.map { it.folioId }.distinct().size > 1 } -> SHARED_STAY
                covers.map { it.folioId }.distinct().size > 1 -> SEPARATE
                else -> SHARED_ALL
            }
    }
}
