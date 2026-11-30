package com.diid.stayflow.billing.domain.service

import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.model.BillingAccount
import com.diid.stayflow.billing.domain.model.BillingAccountStatus
import com.diid.stayflow.billing.domain.model.CashPurpose
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioBalance
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.Payment
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentMethod
import com.diid.stayflow.billing.domain.model.PaymentRequest
import com.diid.stayflow.billing.domain.model.ProRata
import com.diid.stayflow.billing.domain.model.exactAmount
import java.time.Instant

/** B79: fee lines [removed] by id, legacy waivers [trimmed] to a smaller credit, and the fee the guest no longer owes. */
data class RoomFeeReversal(
    val removed: Set<String>,
    val trimmed: List<FolioCharge>,
    val reversed: Long,
)

/**
 * A reversed check-in's folio: lines and money moves posted since the check-in that stop it ([postedCharges],
 * [payments]), and otherwise the room's own early check-in surcharge [removed] by id with its gross [reversed].
 */
data class CheckInReversal(
    val postedCharges: Int,
    val payments: Int,
    val removed: Set<String>,
    val reversed: Long,
) {
    val blocked get() = postedCharges > 0 || payments > 0
}

/** Money rules of contract 04 §2 that depend on the folio and the booking together. */
class BillingPolicy {
    /**
     * Payments need an open folio and a live booking; before check-in they are deposits, after it room payments.
     * A cancelled or no-show booking still collects what its folio is owed (e.g. a fee above the deposit), never more
     * (decisions C1 and B1).
     */
    fun payable(
        folio: Folio,
        booking: BillingAccount,
        balance: FolioBalance,
        amount: Long,
    ): CashPurpose {
        folio.requireOpen()
        return when (booking.status) {
            BillingAccountStatus.HOLD, BillingAccountStatus.CONFIRMED -> {
                CashPurpose.DEPOSIT
            }

            BillingAccountStatus.CHECKED_IN -> {
                CashPurpose.ROOM_PAYMENT
            }

            BillingAccountStatus.CHECKED_OUT -> {
                if (!booking.settleAfterDeparture || amount > balance.balance) {
                    conflict(
                        "Only the outstanding stay balance can be collected after departure",
                        "BILLING_PAYMENT_NOT_ALLOWED",
                        mapOf("status" to booking.status.name, "balance" to balance.balance),
                    )
                }
                CashPurpose.ROOM_PAYMENT
            }

            BillingAccountStatus.CANCELLED, BillingAccountStatus.NO_SHOW -> {
                if (amount <= balance.balance) {
                    CashPurpose.ROOM_PAYMENT
                } else {
                    conflict(
                        "A cancelled or no-show booking only collects its balance due",
                        "BILLING_PAYMENT_NOT_ALLOWED",
                        mapOf("status" to booking.status.name, "balance" to balance.balance),
                    )
                }
            }

            else -> {
                conflict(
                    "The booking does not accept payments",
                    "BILLING_PAYMENT_NOT_ALLOWED",
                    mapOf("status" to booking.status.name),
                )
            }
        }
    }

    /**
     * Who owes a payment on account (it already passed [payable]). It brings no money to the desk, so it settles at
     * most the balance due. OTA_COLLECT is owed by the OTA the booking came from. DIRECT_BILL ("Chuyển công nợ",
     * OPERA's Direct Bill / City Ledger settlement) settles exactly the remaining balance of a stay, or the fees of
     * a cancelled or no-show booking, by the debtor the desk names; a deposit is never transferred.
     */
    fun debtor(
        booking: BillingAccount,
        balance: FolioBalance,
        request: PaymentRequest,
    ): String {
        if (request.method == PaymentMethod.DIRECT_BILL) {
            if (booking.status !in TRANSFERABLE) {
                conflict(
                    "Only a stay in house or a cancelled or no-show booking transfers its balance",
                    "BILLING_PAYMENT_NOT_ALLOWED",
                    mapOf("status" to booking.status.name),
                )
            }
            if (request.amount != balance.balance) {
                conflict(
                    "The balance changed; transfer the current balance",
                    "BILLING_TRANSFER_BALANCE_CHANGED",
                    mapOf("balance" to balance.balance),
                )
            }
            return requireNotNull(request.debtor)
        }
        if (request.amount > balance.balance) {
            conflict(
                "A payment on account settles at most the balance due",
                "BILLING_RECEIVABLE_EXCEEDS_BALANCE",
                mapOf("balance" to maxOf(0L, balance.balance)),
            )
        }
        return booking.channel
            ?: conflict("Only a booking from an OTA channel is collected by the OTA", "BILLING_OTA_COLLECT_NEEDS_OTA_BOOKING")
    }

    /**
     * A refund on account gives back an amount that was settled through a receivable by crediting that receivable:
     * the newest payment of the same method whose receivable still holds the amount (its payment less the credits
     * already given on it and the locked Finance remaining balance), never beyond the overpayment.
     */
    fun creditable(
        folio: Folio,
        balance: FolioBalance,
        payments: List<Payment>,
        method: PaymentMethod,
        amount: Long,
        remainingByPayment: Map<String, Long>,
    ): Payment {
        folio.requireOpen()
        val credited =
            payments
                .filter { it.kind == PaymentKind.REFUND && it.onAccount }
                .groupBy { it.debtId }
                .mapValues { (_, refunds) -> refunds.sumOf { it.amount } }
        val open =
            payments
                .filter { it.kind == PaymentKind.PAYMENT && it.onAccount && it.method == method }
                .map { it to minOf(it.amount - (credited[it.debtId] ?: 0L), remainingByPayment[it.id] ?: 0L) }
        val ceiling = minOf(balance.overpayment, open.maxOfOrNull { it.second } ?: 0L)
        if (amount > ceiling) {
            conflict("A refund cannot exceed the overpayment", "BILLING_REFUND_EXCEEDS_OVERPAYMENT", mapOf("overpayment" to ceiling))
        }
        return open.last { it.second >= amount }.first
    }

    /**
     * A refund in money returns at most what was overpaid and actually received at the desk
     * (`amount ≤ min(−balance, paid − on account)`).
     */
    fun refundable(
        folio: Folio,
        balance: FolioBalance,
        amount: Long,
    ): CashPurpose {
        folio.requireOpen()
        if (amount > balance.refundable) {
            conflict(
                "A refund cannot exceed the overpayment",
                "BILLING_REFUND_EXCEEDS_OVERPAYMENT",
                mapOf("overpayment" to balance.refundable),
            )
        }
        return CashPurpose.REFUND
    }

    /**
     * Manual adjustments are refused on a closed folio and on a cancelled booking. All manual adjustments together
     * reduce the folio by at most its room amount (ROOM and DISCOUNT lines); compensation beyond it is a finance cash
     * entry. Legacy fee waivers offset fees, not the room, and leave that allowance untouched.
     */
    fun adjustable(
        folio: Folio,
        booking: BillingAccount,
        charges: List<FolioCharge>,
        amount: Long,
    ) {
        folio.requireOpen()
        if (booking.status == BillingAccountStatus.CANCELLED) {
            conflict("A cancelled booking cannot be adjusted", "BILLING_ADJUSTMENT_NOT_ALLOWED", mapOf("status" to booking.status.name))
        }
        if (amount > 0) return
        val room = maxOf(0L, sum(charges.filter { it.type.bookingManaged }))
        val manual = charges.filter { it.type == ChargeType.ADJUSTMENT && !it.waivesFees }
        val maxReduction = maxOf(0L, exactAmount { Math.addExact(room, sum(manual)) })
        if (amount < -maxReduction) {
            conflict(
                "Adjustments cannot reduce the folio by more than its room amount",
                "BILLING_ADJUSTMENT_NOT_ALLOWED",
                mapOf("status" to booking.status.name, "maxReduction" to maxReduction),
            )
        }
    }

    /**
     * What each given-up room leaves behind. Money labelled to one room belongs to that room: a given-up room keeps its
     * own and a staying room's is out of reach, each after that room's own [others] lines. The rest of the money paid
     * beyond [others] is shared by room price over [rooms] and the rooms that stay ([remaining]); the shares of [rooms]
     * are kept and the rest stays paid.
     */
    fun roomFees(
        others: List<FolioCharge>,
        payments: List<Payment>,
        rooms: Map<String, Long>,
        remaining: Long,
    ): Map<String, Long> {
        val held =
            payments.mapNotNull { it.reservationId }.distinct().associateWith { room ->
                FolioBalance
                    .of(others.filter { it.originReservationId == room }, payments.filter { it.reservationId == room })
                    .overpayment
            }
        val unlabelled =
            exactAmount {
                held.values.fold(Math.negateExact(FolioBalance.of(others, payments).balance)) { rest, own ->
                    Math.subtractExact(rest, own)
                }
            }
        val shares = ProRata.split(maxOf(0L, unlabelled), rooms.values + remaining)
        return rooms.keys.zip(shares).associate { (room, share) ->
            room to exactAmount { Math.addExact(held[room] ?: 0L, share) }
        }
    }

    /**
     * Cancellation (contract 04 §2): the folio closes when its balance is exactly 0; with money left either way it
     * stays open so the rest can be refunded or collected.
     */
    fun closesOnCancellation(balance: FolioBalance): Boolean = balance.balance == 0L

    /**
     * A payment, refund or adjustment that settles a cancelled or no-show booking's folio closes it.
     */
    fun closesAfterSettlement(
        booking: BillingAccount,
        balance: FolioBalance,
    ): Boolean = booking.status in SETTLED_ON_CLOSE && closesOnCancellation(balance)

    /**
     * B79: a no-show room reinstated inside an in-house booking takes what it kept (CANCELLATION_FEE, ref
     * `BOOKING_ROOM:<bookingRoomId>`) off the folio, as OPERA Cloud removes the no-show posting of a reinstated
     * reservation. Legacy fee waivers stay as long as the fees left need them; what they would credit beyond those fees
     * is trimmed from the newest waiver back, so a waiver never turns into a refund of room charges. The guest stops
     * owing [RoomFeeReversal.reversed]: the room's fee less the part of it already waived.
     */
    fun roomFeeReversal(
        charges: List<FolioCharge>,
        bookingRoomId: String,
        now: Instant,
    ): RoomFeeReversal = feeReversal(charges, setOf(ChargeRef(ChargeRef.BOOKING_ROOM, bookingRoomId)), now)

    /**
     * Whole-booking reinstatement takes off what the no-show kept: the line of the booking and those of [bookingRoomIds].
     * Rooms given up earlier keep theirs, and legacy waivers still covering them stay.
     */
    fun bookingFeeReversal(
        charges: List<FolioCharge>,
        bookingId: String,
        bookingRoomIds: Set<String>,
        now: Instant,
    ): RoomFeeReversal =
        feeReversal(
            charges,
            bookingRoomIds.map { ChargeRef(ChargeRef.BOOKING_ROOM, it) }.toSet() + ChargeRef(ChargeRef.CANCELLATION, bookingId),
            now,
        )

    private fun feeReversal(
        charges: List<FolioCharge>,
        refs: Set<ChargeRef>,
        now: Instant,
    ): RoomFeeReversal {
        val roomFees = charges.filter { it.type == ChargeType.CANCELLATION_FEE && it.ref in refs }
        if (roomFees.isEmpty()) return RoomFeeReversal(emptySet(), emptyList(), 0)
        val fee = sum(roomFees)
        val feesLeft = sum(charges.filter { it.type == ChargeType.CANCELLATION_FEE }) - fee
        val waivers =
            charges.filter { it.waivesFees }.sortedWith(
                compareByDescending<FolioCharge> { it.createdAt }.thenByDescending { it.id },
            )
        val waived = -sum(waivers)
        var over = (waived - maxOf(0L, feesLeft)).coerceIn(0L, waived)
        val reversed = maxOf(0L, fee - over)
        val removed = roomFees.map { it.id }.toMutableSet()
        val trimmed = mutableListOf<FolioCharge>()
        for (waiver in waivers) {
            if (over == 0L) break
            val credit = -waiver.amount
            if (credit <= over) {
                removed += waiver.id
                over -= credit
            } else {
                val left = over - credit
                trimmed += waiver.copy(unitAmount = left, amount = left, updatedAt = maxOf(now, waiver.updatedAt))
                over = 0
            }
        }
        return RoomFeeReversal(removed, trimmed, reversed)
    }

    /**
     * OPERA Cloud allows Reverse Check In only while nothing was posted to the reservation since it checked in (deposits
     * taken before arrival stay). The folio is the booking's, so anything written at or after [since] (the room's check-in)
     * stops it: a payment or refund, or a line other than the booking's own ROOM/DISCOUNT pricing. The one exception is the
     * room's own early check-in surcharge (SURCHARGE `EARLY_CHECK_IN` / [bookingRoomId]): the check-in itself posted it,
     * so the reversal takes it off, as OPERA removes the posting a reinstated no-show made.
     */
    fun checkInReversal(
        charges: List<FolioCharge>,
        payments: List<Payment>,
        bookingRoomId: String,
        since: Instant,
    ): CheckInReversal {
        val early = ChargeRef(ChargeRef.EARLY_CHECK_IN, bookingRoomId)
        val own = charges.filter { it.type == ChargeType.SURCHARGE && it.ref == early }
        val posted =
            charges.count { !it.createdAt.isBefore(since) && !it.type.bookingManaged && it !in own }
        val moved = payments.count { !it.createdAt.isBefore(since) }
        if (posted > 0 || moved > 0) return CheckInReversal(posted, moved, emptySet(), 0)
        return CheckInReversal(
            0,
            0,
            own.map { it.id }.toSet(),
            exactAmount { own.fold(0L) { sum, line -> Math.addExact(sum, line.gross) } },
        )
    }

    private val FolioCharge.waivesFees get() = type == ChargeType.ADJUSTMENT && ref?.type == ChargeRef.FEE_WAIVER

    private fun sum(lines: List<FolioCharge>) = exactAmount { lines.fold(0L) { total, line -> Math.addExact(total, line.amount) } }

    private companion object {
        val SETTLED_ON_CLOSE = setOf(BillingAccountStatus.CANCELLED, BillingAccountStatus.NO_SHOW)
        val TRANSFERABLE = setOf(BillingAccountStatus.CHECKED_IN, BillingAccountStatus.CANCELLED, BillingAccountStatus.NO_SHOW)
    }
}
