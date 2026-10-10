package com.diid.stayflow.billing.domain.service

import com.diid.stayflow.billing.domain.model.Payment
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.ProRata
import com.diid.stayflow.billing.domain.model.exactAmount

/** A live room of the group at the cut and its priced ROOM lines. */
data class DepositRoom(
    val reservationId: String,
    val price: Long,
)

/** The part of [paymentId] that goes with [reservationId]. */
data class DepositShare(
    val paymentId: String,
    val reservationId: String,
    val amount: Long,
)

/**
 * Lays the group's money on its rooms at the cut. Only this object decides who gets what:
 * - money labelled for a live room goes wholly to that room;
 * - money labelled for the whole group is split by room price, payment by payment, the remainder on the last room;
 * - [reserved] stays behind first, out of the group's money, for lines that stay on the group's folio.
 */
object DepositSplit {
    fun plan(
        funds: List<Payment>,
        rooms: List<DepositRoom>,
        reserved: Long,
    ): List<DepositShare> {
        val live = rooms.map { it.reservationId }.toSet()
        val priced = rooms.any { it.price > 0 }
        val weights = rooms.map { if (priced) it.price else 1L }
        var hold = reserved
        return net(funds).flatMap { (payment, amount) ->
            val room = payment.reservationId?.takeIf { it in live }
            if (room != null) return@flatMap listOf(DepositShare(payment.id, room, amount))
            val held = minOf(hold, amount)
            hold -= held
            rooms
                .zip(ProRata.split(amount - held, weights))
                .filter { (_, share) -> share > 0 }
                .map { (target, share) -> DepositShare(payment.id, target.reservationId, share) }
        }
    }

    /**
     * What each payment still holds, oldest first. A refund on account lowers the payment of its receivable, a payout of
     * collected money its source, and a refund in money the newest desk payment it fits on, walking back.
     */
    private fun net(funds: List<Payment>): List<Pair<Payment, Long>> {
        val received = funds.filter { it.kind == PaymentKind.PAYMENT }
        val left = received.associate { it.id to it.amount }.toMutableMap()

        fun take(
            source: Payment,
            amount: Long,
        ): Long {
            val taken = minOf(amount, left.getValue(source.id))
            left[source.id] = left.getValue(source.id) - taken
            return exactAmount { Math.subtractExact(amount, taken) }
        }
        funds.filter { it.kind == PaymentKind.REFUND }.forEach { refund ->
            val own =
                received.filter {
                    it.id == refund.sourcePaymentId || (refund.sourcePaymentId == null && it.debtId != null && it.debtId == refund.debtId)
                }
            val desk = received.filter { !it.onAccount }.asReversed()
            (own.ifEmpty { desk }).fold(refund.amount) { rest, source -> take(source, rest) }
        }
        return received.mapNotNull { payment -> left.getValue(payment.id).takeIf { it > 0 }?.let { payment to it } }
    }
}
