package com.diid.stayflow.billing.domain.model

import com.diid.stayflow.billing.domain.exception.invalid
import java.time.Instant

/** Immutable signed service movement; the folio line remains the current amount owed by the guest. */
data class ServiceRevenueEntry(
    val id: String,
    val accommodationId: String,
    val folioId: String,
    val chargeId: String,
    val amount: Long,
    val vatAmount: Long,
    val postedAt: Instant,
    val originReservationId: String? = null,
) {
    companion object {
        fun change(
            id: String,
            previous: FolioCharge?,
            current: FolioCharge,
            at: Instant,
        ): ServiceRevenueEntry? {
            if (current.type != ChargeType.SERVICE || previous?.let {
                    it.id != current.id || it.accommodationId != current.accommodationId || it.folioId != current.folioId ||
                        it.type != ChargeType.SERVICE || it.originReservationId != current.originReservationId
                } == true
            ) {
                invalid("Service revenue must belong to the same service charge")
            }
            val amount = Math.subtractExact(current.amount, previous?.amount ?: 0)
            val vat = Math.subtractExact(current.vatAmount, previous?.vatAmount ?: 0)
            if (amount == 0L && vat == 0L) return null
            return ServiceRevenueEntry(
                id,
                current.accommodationId,
                current.folioId,
                current.id,
                amount,
                vat,
                at,
                current.originReservationId,
            )
        }
    }
}
