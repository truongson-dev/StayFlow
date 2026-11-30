package com.diid.stayflow.billing.domain.model

import com.diid.stayflow.billing.domain.exception.invalid
import java.time.Instant

/**
 * Money of [paymentId] moved between two folios of one booking. It is never a new payment, so the cash book, shifts,
 * reports and DiFlow never read it. A row is never changed: undoing a move writes the opposite row.
 */
data class FolioTransfer(
    val id: String,
    val accommodationId: String,
    val bookingId: String,
    val paymentId: String,
    val fromFolioId: String,
    val toFolioId: String,
    val amount: Long,
    val createdAt: Instant,
) {
    init {
        if (amount < 1) invalid("A transfer moves money")
        if (fromFolioId == toFolioId) invalid("A transfer leaves its folio")
    }
}

/** A transfer with the payment it moved. */
data class MovedMoney(
    val transfer: FolioTransfer,
    val payment: Payment,
)

/** What a folio can really spend: its own money rows less what left, plus what arrived, each still its original payment. */
object FolioFunds {
    fun of(
        folioId: String,
        own: List<Payment>,
        moved: List<MovedMoney>,
    ): List<Payment> {
        if (moved.isEmpty()) return own
        val net =
            moved.groupBy { it.payment.id }.mapValues { (_, rows) ->
                exactAmount {
                    rows.fold(0L) { sum, row ->
                        if (row.transfer.toFolioId == folioId) {
                            Math.addExact(sum, row.transfer.amount)
                        } else {
                            Math.subtractExact(sum, row.transfer.amount)
                        }
                    }
                }
            }
        val kept =
            own.mapNotNull { payment ->
                val left = exactAmount { Math.addExact(payment.amount, net[payment.id] ?: 0L) }
                if (left > 0) payment.copy(amount = left) else null
            }
        val arrived =
            moved
                .map { it.payment }
                .distinctBy { it.id }
                .filter { it.folioId != folioId }
                .mapNotNull { payment -> net.getValue(payment.id).takeIf { it > 0 }?.let { payment.copy(amount = it) } }
        return (kept + arrived).sortedWith(compareBy<Payment> { it.createdAt }.thenBy { it.id })
    }
}
