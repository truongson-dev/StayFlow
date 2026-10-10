package com.diid.stayflow.billing

import com.diid.stayflow.billing.domain.exception.BillingFailure
import com.diid.stayflow.billing.domain.exception.BillingFailureKind
import com.diid.stayflow.billing.domain.model.BillingAccount
import com.diid.stayflow.billing.domain.model.BillingAccountStatus
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.CashPurpose
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.ExtraVat
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioBalance
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.model.Payment
import com.diid.stayflow.billing.domain.model.PaymentBacking
import com.diid.stayflow.billing.domain.model.PaymentIdempotency
import com.diid.stayflow.billing.domain.model.PaymentIdempotencySource
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentMethod
import com.diid.stayflow.billing.domain.model.PaymentRequest
import com.diid.stayflow.billing.domain.model.ReceivableContact
import com.diid.stayflow.billing.domain.model.ServiceRevenueEntry
import com.diid.stayflow.billing.domain.service.BillingPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.Executable
import java.time.Instant

class BillingDomainTest {
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val actor = BillingActorRef("STAFF", "staff-1")
    private val policy = BillingPolicy()
    private val folio = Folio.open("folio-1", "hotel-a", "booking-1", now)

    private fun fails(
        code: String,
        kind: BillingFailureKind = BillingFailureKind.CONFLICT,
        block: () -> Unit,
    ): BillingFailure {
        val failure = assertThrows(BillingFailure::class.java, Executable(block))
        assertEquals(code, failure.code)
        assertEquals(kind, failure.kind)
        return failure
    }

    private fun charge(
        type: ChargeType,
        amount: Long,
        quantity: Int = 1,
    ) = FolioCharge.post(
        "c-$type-$amount",
        folio,
        type,
        "$type line",
        quantity,
        amount / quantity,
        null,
        null,
        null,
        now,
        originReservationId = "room-1",
    )

    @Test fun `checkout money stays exact across lines VAT and the resulting balance`() {
        val maximum = 9_007_199_254_740_991L
        FolioBalance.requireSupportedAmounts(listOf(charge(ChargeType.EXTRA, maximum)), emptyList())
        val unsafe =
            listOf(
                listOf(charge(ChargeType.EXTRA, maximum + 1)),
                listOf(charge(ChargeType.EXTRA, maximum), charge(ChargeType.EXTRA, 1)),
                listOf(
                    FolioCharge.post(
                        "taxed",
                        folio,
                        ChargeType.EXTRA,
                        "Damage",
                        9000,
                        1_000_000_000_000,
                        10,
                        null,
                        actor,
                        now,
                        originReservationId = "room-1",
                    ),
                ),
                listOf(charge(ChargeType.EXTRA, maximum + 1), charge(ChargeType.DISCOUNT, -(maximum + 1))),
            )
        unsafe.forEach { lines ->
            assertThrows(BillingFailure::class.java) { FolioBalance.requireSupportedAmounts(lines, emptyList()) }
        }
        assertThrows(BillingFailure::class.java) {
            FolioBalance.requireSupportedAmounts(listOf(charge(ChargeType.EXTRA, maximum)), listOf(payment(PaymentKind.REFUND, 1)))
        }
    }

    @Test fun `service journal preserves rounded VAT differences and ignores unchanged money`() {
        val original =
            FolioCharge.post(
                "journal-charge",
                folio,
                ChargeType.SERVICE,
                "Service",
                1,
                14,
                10,
                null,
                actor,
                now,
                originReservationId = "room-1",
            )
        val revised = original.reprice(6, null, now.plusSeconds(86_400))
        val movement = requireNotNull(ServiceRevenueEntry.change("delta", original, revised, revised.updatedAt))
        assertEquals(-8L, movement.amount)
        // Both snapshots round VAT to 1: VAT of the -8 delta alone would incorrectly refund 1.
        assertEquals(0L, movement.vatAmount)
        assertEquals(null, ServiceRevenueEntry.change("noop", revised, revised, revised.updatedAt))
        assertThrows(BillingFailure::class.java) {
            ServiceRevenueEntry.change("foreign", original, revised.copy(accommodationId = "hotel-b"), now)
        }
    }

    /** A waiver written before fee waiving was removed: reports and reversals still read it. */
    private fun legacyWaiver(
        id: String,
        owed: Long,
        at: Instant,
    ) = FolioCharge
        .adjustment(id, folio, -owed, null, "Waived", actor, at, originReservationId = "room-1", moneyKind = MoneyKind.STAY)
        .copy(ref = ChargeRef(ChargeRef.FEE_WAIVER, id))

    private fun payment(
        kind: PaymentKind,
        amount: Long,
    ) = Payment.record(
        "p-$kind-$amount",
        folio,
        PaymentRequest.of(kind, "CARD", amount, null, if (kind == PaymentKind.REFUND) "Overpaid" else null),
        PaymentIdempotency("key-$kind-$amount", "fp"),
        PaymentBacking.Cash("cash-$kind-$amount", null),
        actor,
        now,
    )

    /** A payment or refund on account of [method], backed by the receivable [debtId]. */
    private fun onAccount(
        id: String,
        kind: PaymentKind,
        method: PaymentMethod,
        amount: Long,
        debtId: String,
    ) = Payment.record(
        id,
        folio,
        PaymentRequest(kind, method, amount, null, if (kind == PaymentKind.REFUND) "Overpaid" else null, null),
        PaymentIdempotency("key-$id", "fp"),
        PaymentBacking.Receivable(debtId),
        actor,
        now,
    )

    private fun booking(
        status: BillingAccountStatus,
        channel: String? = null,
    ) = BillingAccount("booking-1", "BK-1", status, channel)

    @Test fun `the balance is charges minus payments net of refunds`() {
        val charges = listOf(charge(ChargeType.ROOM, 500_000), charge(ChargeType.DISCOUNT, -50_000), charge(ChargeType.SERVICE, 60_000, 2))
        val balance = FolioBalance.of(charges, listOf(payment(PaymentKind.PAYMENT, 600_000), payment(PaymentKind.REFUND, 40_000)))
        assertEquals(510_000, balance.total)
        assertEquals(560_000, balance.paid)
        assertEquals(-50_000, balance.balance)
        assertEquals(50_000, balance.overpayment)
        assertEquals(0, FolioBalance(100, 40).overpayment)
        assertEquals(-10_000, balance.with(payment(PaymentKind.REFUND, 40_000)).balance)
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { FolioBalance(Long.MAX_VALUE, -1).balance }
    }

    @Test fun `charge lines keep their sign and amount rules`() {
        assertEquals(60_000, charge(ChargeType.SERVICE, 60_000, 3).amount)
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { charge(ChargeType.DISCOUNT, 10) }
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { charge(ChargeType.ROOM, -10) }
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) {
            FolioCharge.post("c", folio, ChargeType.SERVICE, "x", 0, 10, null, null, null, now, originReservationId = "room-1")
        }
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) {
            FolioCharge.post("c", folio, ChargeType.EXTRA, "x", 2, Long.MAX_VALUE, null, null, null, now, originReservationId = "room-1")
        }
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { ChargeRef("SERVICE_ORDER", " ") }
        assertEquals(
            -5_000,
            FolioCharge
                .adjustment(
                    "a",
                    folio,
                    -5_000,
                    null,
                    " Goodwill ",
                    actor,
                    now,
                    originReservationId = "room-1",
                    moneyKind = MoneyKind.STAY,
                ).amount,
        )
        val zero =
            fails(
                "BILLING_INVALID_INPUT",
                BillingFailureKind.INVALID_INPUT,
            ) { FolioCharge.adjustment("a", folio, 0, null, "x", actor, now, originReservationId = "room-1", moneyKind = MoneyKind.STAY) }
        assertEquals("amount", zero.params["field"])
        val reason =
            fails(
                "BILLING_INVALID_INPUT",
                BillingFailureKind.INVALID_INPUT,
            ) { FolioCharge.adjustment("a", folio, 5, null, " ", actor, now, originReservationId = "room-1", moneyKind = MoneyKind.STAY) }
        assertEquals("reason", reason.params["field"])
    }

    @Test fun `each line carries the VAT of its own amount and the folio owes the gross`() {
        fun line(
            type: ChargeType,
            amount: Long,
            vat: Int?,
        ) = FolioCharge.post("v-$type-$amount", folio, type, "$type line", 1, amount, vat, null, actor, now, originReservationId = "room-1")
        val room = line(ChargeType.ROOM, 500_005, 8)
        assertEquals(40_000, room.vatAmount)
        assertEquals(540_005, room.gross)
        val discount = line(ChargeType.DISCOUNT, -50_007, 8)
        assertEquals(-4_001, discount.vatAmount)
        val exempt = line(ChargeType.SERVICE, 60_000, null)
        assertEquals(0, exempt.vatAmount)
        val fee = line(ChargeType.CANCELLATION_FEE, 100_000, null)
        assertEquals(645_997, FolioBalance.of(listOf(room, discount, exempt, fee), emptyList()).total)
        assertEquals(36_008, line(ChargeType.SERVICE, 10_000, 8).reprice(450_100, null, now).vatAmount)
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { line(ChargeType.CANCELLATION_FEE, 100_000, 8) }
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { line(ChargeType.ROOM, 100_000, 101) }
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { room.copy(vatAmount = 40_001) }
        assertEquals(
            -800,
            FolioCharge
                .adjustment(
                    "a",
                    folio,
                    -10_000,
                    8,
                    "Goodwill",
                    actor,
                    now,
                    originReservationId = "room-1",
                    moneyKind = MoneyKind.STAY,
                ).vatAmount,
        )
    }

    @Test fun `a checkout extra takes the hotel rate, the standard rate for excise goods or no VAT`() {
        assertEquals(listOf(8, 10, null), ExtraVat.entries.map { it.percent(8) })
        assertEquals(listOf(10, 10, null), ExtraVat.entries.map { it.percent(10) })
        // VAT off: nothing is taxed, compensation stays outside VAT.
        assertEquals(listOf(0, 0, null), ExtraVat.entries.map { it.percent(0) })
        assertEquals(ExtraVat.FULL_RATE, ExtraVat.parse("FULL_RATE", "extras[0].vat"))
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { ExtraVat.parse("8", "extras[0].vat") }
    }

    @Test fun `a reinstated room takes only its own no-show fee off and trims waivers to the fees left`() {
        fun fee(
            room: String,
            amount: Long,
        ) = FolioCharge.post(
            "fee-$room",
            folio,
            ChargeType.CANCELLATION_FEE,
            "No-show fee",
            1,
            amount,
            null,
            ChargeRef(ChargeRef.BOOKING_ROOM, room),
            null,
            now,
            originReservationId = "room-1",
        )
        val room = charge(ChargeType.ROOM, 1_000_000)
        val a = fee("br-a", 300_000)
        val b = fee("br-b", 200_000)
        // No waiver: the room's fee is reversed whole, the other room's fee stays.
        val plain = policy.roomFeeReversal(listOf(room, a, b), "br-a", now)
        assertEquals(setOf("fee-br-a"), plain.removed)
        assertEquals(emptyList<FolioCharge>(), plain.trimmed)
        assertEquals(300_000, plain.reversed)
        // A room without a fee changes nothing.
        assertEquals(0, policy.roomFeeReversal(listOf(room, b), "br-a", now).reversed)
        // Both fees waived (500k): 200k of fees are left, so 300k of waiver goes, the newest first; nothing was owed.
        val older = legacyWaiver("w-old", 100_000, now.minusSeconds(60))
        val newer = legacyWaiver("w-new", 400_000, now)
        val waived = policy.roomFeeReversal(listOf(room, a, b, older, newer), "br-a", now.plusSeconds(1))
        assertEquals(setOf("fee-br-a"), waived.removed)
        assertEquals(listOf(-100_000L), waived.trimmed.map { it.amount })
        assertEquals("w-new", waived.trimmed.single().id)
        assertEquals(0, waived.reversed)
        // Waiver only partly covering the fees (100k of 500k): it still fits the fees left, the whole fee is reversed.
        val partial = policy.roomFeeReversal(listOf(room, a, b, older), "br-a", now)
        assertEquals(setOf("fee-br-a"), partial.removed)
        assertEquals(300_000, partial.reversed)
        // The only fee, waived in two parts: every waiver goes with it.
        val split =
            policy.roomFeeReversal(
                listOf(room, a, older, legacyWaiver("w-2", 200_000, now)),
                "br-a",
                now,
            )
        assertEquals(setOf("fee-br-a", "w-old", "w-2"), split.removed)
        assertEquals(0, split.reversed)
    }

    @Test fun `whole booking reinstatement preserves waiver coverage of earlier cancelled rooms`() {
        val oldRoomFee =
            FolioCharge.post(
                "old-room",
                folio,
                ChargeType.CANCELLATION_FEE,
                "Room fee",
                1,
                100_000,
                null,
                ChargeRef(ChargeRef.BOOKING_ROOM, "room-a"),
                actor,
                now.minusSeconds(60),
                originReservationId = "room-1",
            )
        val noShowFee =
            FolioCharge.post(
                "no-show",
                folio,
                ChargeType.CANCELLATION_FEE,
                "No show",
                1,
                200_000,
                null,
                ChargeRef(ChargeRef.CANCELLATION, requireNotNull(folio.bookingId)),
                actor,
                now,
                originReservationId = "room-1",
            )
        val waiver = legacyWaiver("waiver", 300_000, now.plusSeconds(1))
        val result =
            policy.bookingFeeReversal(
                listOf(oldRoomFee, noShowFee, waiver),
                requireNotNull(folio.bookingId),
                setOf("room-b"),
                now.plusSeconds(2),
            )
        assertEquals(setOf("no-show"), result.removed)
        assertEquals(-100_000, result.trimmed.single().amount)
        assertEquals(0, result.reversed)
        val partial =
            policy.bookingFeeReversal(
                listOf(
                    oldRoomFee,
                    noShowFee,
                    legacyWaiver("partial", 50_000, now.plusSeconds(1)),
                ),
                requireNotNull(folio.bookingId),
                setOf("room-b"),
                now,
            )
        assertEquals(emptyList<FolioCharge>(), partial.trimmed)
        assertEquals(200_000, partial.reversed)
        // The rooms the no-show marked give their shares back too; a room given up earlier keeps its own.
        val byRoom =
            policy.bookingFeeReversal(listOf(oldRoomFee, noShowFee), requireNotNull(folio.bookingId), setOf("room-a"), now)
        assertEquals(setOf("old-room", "no-show"), byRoom.removed)
        assertEquals(300_000, byRoom.reversed)
    }

    @Test fun `a room given up keeps its share of the money paid by room price`() {
        val paid = listOf(payment(PaymentKind.PAYMENT, 300))

        fun fees(
            others: List<FolioCharge>,
            rooms: Map<String, Long>,
            remaining: Long,
            money: List<Payment> = paid,
        ) = policy.roomFees(others, money, rooms, remaining)
        assertEquals(mapOf("a" to 100L), fees(emptyList(), mapOf("a" to 100), 200))
        // The second room of three: the first one's share is already on the folio.
        assertEquals(mapOf("b" to 100L), fees(listOf(charge(ChargeType.CANCELLATION_FEE, 100)), mapOf("b" to 100), 100))
        // Part of the deposit, and several rooms at once.
        assertEquals(mapOf("a" to 20L), fees(emptyList(), mapOf("a" to 100), 200, listOf(payment(PaymentKind.PAYMENT, 60))))
        assertEquals(mapOf("a" to 100L, "b" to 100L), fees(emptyList(), mapOf("a" to 100, "b" to 100), 100))
        // What other lines owe comes first; nothing paid means no loss.
        assertEquals(mapOf("a" to 0L), fees(listOf(charge(ChargeType.SERVICE, 300)), mapOf("a" to 100), 200))
        assertEquals(mapOf("a" to 0L), fees(emptyList(), mapOf("a" to 100), 200, emptyList()))
    }

    @Test fun `a label keeps money with its room, and only money without one splits by room price`() {
        fun labelled(
            room: String?,
            amount: Long,
        ) = payment(PaymentKind.PAYMENT, amount).copy(id = "p-$room-$amount", reservationId = room)

        fun roomCharge(
            room: String,
            amount: Long,
        ) = charge(ChargeType.SERVICE, amount).copy(id = "c-$room-$amount", originReservationId = room)

        fun fee(
            others: List<FolioCharge>,
            money: List<Payment>,
        ) = policy.roomFees(others, money, mapOf("b" to 100), 100).getValue("b")
        assertEquals(0, fee(emptyList(), listOf(labelled("a", 100))))
        assertEquals(50, fee(emptyList(), listOf(labelled("b", 50))))
        assertEquals(50, fee(emptyList(), listOf(labelled("b", 30), labelled("a", 70), labelled(null, 40))))
        // A refund on the label takes the money back, and the room's own lines are paid from its own money.
        val refund = payment(PaymentKind.REFUND, 20).copy(reservationId = "b")
        assertEquals(30, fee(emptyList(), listOf(labelled("b", 50), refund)))
        assertEquals(30, fee(listOf(roomCharge("b", 20)), listOf(labelled("b", 50))))
        // What a labelled room still owes comes out of the shared money, as any other line.
        assertEquals(20, fee(listOf(roomCharge("a", 60)), listOf(labelled("a", 20), labelled(null, 80))))
    }

    @Test fun `a check-in is reversed only while nothing was posted or paid since and takes its own early surcharge off`() {
        val checkedIn = now.plusSeconds(600)
        val later = checkedIn.plusSeconds(60)

        fun line(
            id: String,
            type: ChargeType,
            amount: Long,
            ref: ChargeRef?,
            at: Instant,
        ) = FolioCharge.post(id, folio, type, "$type line", 1, amount, null, ref, null, at, originReservationId = "room-1")
        val room = line("room", ChargeType.ROOM, 1_000_000, null, now)
        val repriced = line("room-2", ChargeType.ROOM, 500_000, null, later)
        val early = line("early-a", ChargeType.SURCHARGE, 200_000, ChargeRef(ChargeRef.EARLY_CHECK_IN, "br-a"), checkedIn)
        val otherEarly = line("early-b", ChargeType.SURCHARGE, 150_000, ChargeRef(ChargeRef.EARLY_CHECK_IN, "br-b"), checkedIn)
        val deposit = payment(PaymentKind.PAYMENT, 300_000)
        // A deposit taken before the check-in and the booking's own room pricing stay; the room's surcharge comes off.
        val clean = policy.checkInReversal(listOf(room, repriced, early), listOf(deposit), "br-a", checkedIn)
        assertFalse(clean.blocked)
        assertEquals(setOf("early-a"), clean.removed)
        assertEquals(early.gross, clean.reversed)
        // Another room's early surcharge posted since is a posting like any other.
        val other = policy.checkInReversal(listOf(room, early, otherEarly), emptyList(), "br-a", checkedIn)
        assertTrue(other.blocked)
        assertEquals(1, other.postedCharges)
        assertEquals(emptySet<String>(), other.removed)
        assertEquals(0, other.reversed)
        // A service posted or a payment taken at or after the check-in stops it; one before it does not.
        val service = line("svc", ChargeType.SERVICE, 60_000, null, checkedIn)
        assertEquals(1, policy.checkInReversal(listOf(room, service), emptyList(), "br-a", checkedIn).postedCharges)
        assertFalse(policy.checkInReversal(listOf(room, service), emptyList(), "br-a", checkedIn.plusSeconds(1)).blocked)
        val paid = policy.checkInReversal(listOf(room), listOf(deposit), "br-a", now)
        assertEquals(0, paid.postedCharges)
        assertEquals(1, paid.payments)
        // No surcharge: nothing to take off.
        assertEquals(0, policy.checkInReversal(listOf(room), emptyList(), "br-a", checkedIn).reversed)
    }

    @Test fun `a service line is repriced as one unit and only service lines are`() {
        val service = charge(ChargeType.SERVICE, 60_000, 2).reprice(0, null, now)
        assertEquals(1, service.quantity)
        assertEquals(0, service.amount)
        assertEquals("SERVICE line", service.description)
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { charge(ChargeType.ROOM, 1).reprice(2, null, now) }
        // A one-item order part keeps its real quantity (SL) and unit price.
        val two = charge(ChargeType.SERVICE, 10_000, 1).reprice(60_000, null, now, quantity = 2)
        assertEquals(2, two.quantity)
        assertEquals(30_000, two.unitAmount)
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) {
            charge(ChargeType.SERVICE, 10_000, 1).reprice(50_001, null, now, quantity = 2)
        }
    }

    @Test fun `payments are deposits before check-in and room payments after it`() {
        val due = FolioBalance(1_000, 0)
        assertEquals(CashPurpose.DEPOSIT, policy.payable(folio, booking(BillingAccountStatus.HOLD), due, 5_000))
        assertEquals(CashPurpose.DEPOSIT, policy.payable(folio, booking(BillingAccountStatus.CONFIRMED), due, 5_000))
        assertEquals(CashPurpose.ROOM_PAYMENT, policy.payable(folio, booking(BillingAccountStatus.CHECKED_IN), due, 5_000))
        assertEquals(
            "CHECKED_OUT",
            fails(
                "BILLING_PAYMENT_NOT_ALLOWED",
            ) { policy.payable(folio, booking(BillingAccountStatus.CHECKED_OUT), due, 1) }.params["status"],
        )
        val closed = folio.close(FolioBalance(0, 0), now)
        fails("BILLING_FOLIO_CLOSED") { policy.payable(closed, booking(BillingAccountStatus.CHECKED_IN), due, 1) }
    }

    @Test fun `a cancelled or no-show booking collects at most its balance due`() {
        for (status in listOf(BillingAccountStatus.CANCELLED, BillingAccountStatus.NO_SHOW)) {
            val cancelled = booking(status)
            assertEquals(CashPurpose.ROOM_PAYMENT, policy.payable(folio, cancelled, FolioBalance(1_000, 400), 600))
            assertEquals(CashPurpose.ROOM_PAYMENT, policy.payable(folio, cancelled, FolioBalance(1_000, 400), 1))
            val over = fails("BILLING_PAYMENT_NOT_ALLOWED") { policy.payable(folio, cancelled, FolioBalance(1_000, 400), 601) }
            assertEquals(status.name, over.params["status"])
            assertEquals(600L, over.params["balance"])
            fails("BILLING_PAYMENT_NOT_ALLOWED") { policy.payable(folio, cancelled, FolioBalance(0, 0), 1) }
            fails("BILLING_FOLIO_CLOSED") { policy.payable(folio.close(FolioBalance(0, 0), now), cancelled, FolioBalance(0, 0), 1) }
        }
    }

    @Test fun `a refund returns at most the overpayment`() {
        assertEquals(CashPurpose.REFUND, policy.refundable(folio, FolioBalance(100, 150), 50))
        assertEquals(
            50L,
            fails("BILLING_REFUND_EXCEEDS_OVERPAYMENT") {
                policy.refundable(folio, FolioBalance(100, 150), 51)
            }.params["overpayment"],
        )
        fails("BILLING_REFUND_EXCEEDS_OVERPAYMENT") { policy.refundable(folio, FolioBalance(100, 100), 1) }
        // A negative total is not money the guest paid: nothing paid, nothing refunded.
        val unpaid = fails("BILLING_REFUND_EXCEEDS_OVERPAYMENT") { policy.refundable(folio, FolioBalance(-300, 0), 1) }
        assertEquals(0L, unpaid.params["overpayment"])
        assertEquals(100L, FolioBalance(-200, 100).refundable)
        val reason =
            fails(
                "BILLING_INVALID_INPUT",
                BillingFailureKind.INVALID_INPUT,
            ) { PaymentRequest.of(PaymentKind.REFUND, "CARD", 10, null, " ") }
        assertEquals("reason", reason.params["field"])
        assertEquals(PaymentMethod.CASH, PaymentRequest.of(PaymentKind.PAYMENT, "CASH", 1, null, null).method)
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { PaymentRequest.of(PaymentKind.PAYMENT, "CASH", 0, null, null) }
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { PaymentRequest.of(PaymentKind.PAYMENT, "GOLD", 1, null, null) }
    }

    @Test fun `an idempotency key replays the same request and rejects another`() {
        val stored = PaymentIdempotency("key-1", "fingerprint-a")
        stored.requireSameRequest(PaymentIdempotency("key-1", "fingerprint-a"))
        fails("BILLING_IDEMPOTENCY_CONFLICT") { stored.requireSameRequest(PaymentIdempotency("key-1", "fingerprint-b")) }
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { PaymentIdempotency.requireKey(" ") }
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) { PaymentIdempotency.requireKey("k".repeat(201)) }
    }

    @Test fun `only a closure's own internal key marks a closure transfer`() {
        val key = PaymentIdempotency.closureKey("booking", now)
        assertEquals("booking-closure:booking:${now.toEpochMilli()}", key)
        assertTrue(PaymentIdempotency(key, "fp", PaymentIdempotencySource.INTERNAL).closesBooking)
        assertFalse(PaymentIdempotency(key, "fp").closesBooking)
        assertFalse(PaymentIdempotency(PaymentIdempotency.closureReturnKey("p"), "fp", PaymentIdempotencySource.INTERNAL).closesBooking)
    }

    @Test fun `a folio closes once settled at a zero balance`() {
        assertEquals(1_000L, fails("BILLING_BALANCE_DUE") { folio.close(FolioBalance(1_000, 0), now) }.params["balance"])
        // An overpaid folio stays open so the overpayment can still be refunded.
        assertEquals(-500L, fails("BILLING_CONFLICT") { folio.close(FolioBalance(1_000, 1_500), now) }.params["balance"])
        val closed = folio.close(FolioBalance(1_000, 1_000), now)
        assertEquals(FolioStatus.CLOSED, closed.status)
        assertEquals(now, closed.closedAt)
        assertSame(closed, closed.close(FolioBalance(5, 0), now.plusSeconds(60)))
        fails("BILLING_FOLIO_CLOSED") { closed.requireOpen() }
    }

    @Test fun `adjustments together reduce at most the room amount after its discount`() {
        val stay = booking(BillingAccountStatus.CHECKED_IN)
        val room = listOf(charge(ChargeType.ROOM, 300), charge(ChargeType.DISCOUNT, -100), charge(ChargeType.SERVICE, 500))
        policy.adjustable(folio, stay, room, -200)
        val roomCap = fails("BILLING_ADJUSTMENT_NOT_ALLOWED") { policy.adjustable(folio, stay, room, -201) }
        assertEquals(200L, roomCap.params["maxReduction"])
        val adjusted = room + charge(ChargeType.ADJUSTMENT, -150) + charge(ChargeType.ADJUSTMENT, 30)
        policy.adjustable(folio, stay, adjusted, -80)
        assertEquals(80L, fails("BILLING_ADJUSTMENT_NOT_ALLOWED") { policy.adjustable(folio, stay, adjusted, -81) }.params["maxReduction"])
        // Increases stay allowed even when a shorter stay left the adjustments above the room amount.
        policy.adjustable(folio, stay, listOf(charge(ChargeType.ADJUSTMENT, -500)), 10)
        assertEquals(0L, fails("BILLING_ADJUSTMENT_NOT_ALLOWED") { policy.adjustable(folio, stay, emptyList(), -1) }.params["maxReduction"])
    }

    @Test fun `a payment on account is backed by a receivable and brings no money to the desk`() {
        val ota = onAccount("p-ota", PaymentKind.PAYMENT, PaymentMethod.OTA_COLLECT, 700, "debt-1")
        assertTrue(ota.onAccount)
        assertEquals(null, ota.cashEntryId)
        val balance = FolioBalance.of(listOf(charge(ChargeType.ROOM, 1_000)), listOf(payment(PaymentKind.PAYMENT, 500), ota))
        assertEquals(1_200, balance.paid)
        assertEquals(700, balance.onAccount)
        assertEquals(500, balance.received)
        // The overpayment is 200, all of it refundable in money: the desk received 500.
        assertEquals(200, balance.refundable)
        assertEquals(0, FolioBalance(100, 300, 300).refundable)
        assertEquals(
            balance.copy(paid = 1_300, onAccount = 800),
            balance.with(onAccount("p-2", PaymentKind.PAYMENT, PaymentMethod.OTA_COLLECT, 100, "debt-2")),
        )
        assertEquals(balance.copy(paid = 1_100), balance.with(payment(PaymentKind.REFUND, 100)))
        // A payment is backed by exactly one of a cash line and a receivable; DIRECT_BILL always by a receivable.
        val invalid = BillingFailureKind.INVALID_INPUT
        fails("BILLING_INVALID_INPUT", invalid) { ota.copy(cashEntryId = "cash-1") }
        fails("BILLING_INVALID_INPUT", invalid) { ota.copy(debtId = null) }
        fails("BILLING_INVALID_INPUT", invalid) { ota.copy(cashShiftId = "shift-1") }
        fails("BILLING_INVALID_INPUT", invalid) { ota.copy(method = PaymentMethod.CARD) }
        fails("BILLING_INVALID_INPUT", invalid) { ota.copy(method = PaymentMethod.DIRECT_BILL, debtId = null, cashEntryId = "cash-1") }
    }

    @Test fun `only a transfer names a debtor and the desk cannot pick DIRECT_BILL`() {
        val transfer = PaymentRequest.transfer(900, "  Công ty ABC ", null)
        assertEquals(PaymentMethod.DIRECT_BILL, transfer.method)
        assertEquals("Công ty ABC", transfer.debtor)
        val invalid = BillingFailureKind.INVALID_INPUT
        assertEquals("partyName", fails("BILLING_INVALID_INPUT", invalid) { PaymentRequest.transfer(900, " ", null) }.params["field"])
        fails("BILLING_INVALID_INPUT", invalid) { PaymentRequest.transfer(900, "x".repeat(161), null) }
        fails("BILLING_INVALID_INPUT", invalid) { PaymentRequest.transfer(0, "ABC", null) }
        val desk = fails("BILLING_INVALID_INPUT", invalid) { PaymentRequest.of(PaymentKind.PAYMENT, "DIRECT_BILL", 1, null, null) }
        assertEquals("method", desk.params["field"])
        fails("BILLING_INVALID_INPUT", invalid) { PaymentRequest(PaymentKind.PAYMENT, PaymentMethod.CARD, 1, null, null, "ABC") }
    }

    @Test fun `a contact has at least one part and belongs to a transfer`() {
        assertEquals(ReceivableContact("Chị Lan", null, "lan@abc.vn"), ReceivableContact.of(" Chị Lan ", " ", "lan@abc.vn"))
        assertEquals(null, ReceivableContact.of(null, "", "  "))
        val contact = ReceivableContact("Chị Lan", null, null)
        assertEquals(contact, PaymentRequest.transfer(900, "ABC", null, contact).contact)
        fails("BILLING_INVALID_INPUT", BillingFailureKind.INVALID_INPUT) {
            PaymentRequest(PaymentKind.PAYMENT, PaymentMethod.CARD, 1, null, null, contact = contact)
        }
    }

    @Test fun `a transfer settles exactly the balance of a stay and OTA_COLLECT is owed by the OTA`() {
        val due = FolioBalance(1_000, 400)
        val transfer = PaymentRequest.transfer(600, "Công ty ABC", "Hợp đồng 12")
        assertEquals("Công ty ABC", policy.debtor(booking(BillingAccountStatus.CHECKED_IN), due, transfer))
        assertEquals("Công ty ABC", policy.debtor(booking(BillingAccountStatus.NO_SHOW), due, transfer))
        val changed =
            fails(
                "BILLING_TRANSFER_BALANCE_CHANGED",
            ) { policy.debtor(booking(BillingAccountStatus.CHECKED_IN), FolioBalance(1_000, 500), transfer) }
        assertEquals(500L, changed.params["balance"])
        val deposit = fails("BILLING_PAYMENT_NOT_ALLOWED") { policy.debtor(booking(BillingAccountStatus.CONFIRMED), due, transfer) }
        assertEquals("CONFIRMED", deposit.params["status"])

        val ota = PaymentRequest.of(PaymentKind.PAYMENT, "OTA_COLLECT", 600, "AGD-1", null)
        assertEquals("Agoda", policy.debtor(booking(BillingAccountStatus.CONFIRMED, "Agoda"), due, ota))
        val over = PaymentRequest.of(PaymentKind.PAYMENT, "OTA_COLLECT", 601, null, null)
        assertEquals(
            600L,
            fails("BILLING_RECEIVABLE_EXCEEDS_BALANCE") {
                policy.debtor(booking(BillingAccountStatus.CHECKED_IN, "Agoda"), due, over)
            }.params["balance"],
        )
        fails("BILLING_OTA_COLLECT_NEEDS_OTA_BOOKING") { policy.debtor(booking(BillingAccountStatus.CHECKED_IN), due, ota) }
    }

    @Test fun `a refund on account credits the newest receivable of its method that still holds the amount`() {
        val first = onAccount("p-1", PaymentKind.PAYMENT, PaymentMethod.OTA_COLLECT, 300, "debt-1")
        val second = onAccount("p-2", PaymentKind.PAYMENT, PaymentMethod.OTA_COLLECT, 200, "debt-2")
        val credit = onAccount("r-1", PaymentKind.REFUND, PaymentMethod.OTA_COLLECT, 150, "debt-2")
        val payments = listOf(first, second, credit, payment(PaymentKind.PAYMENT, 400))
        val balance = FolioBalance(0, 750, 350)
        val remaining = mapOf(first.id to 300L, second.id to 50L)
        assertSame(second, policy.creditable(folio, balance, payments, PaymentMethod.OTA_COLLECT, 50, remaining))
        assertSame(first, policy.creditable(folio, balance, payments, PaymentMethod.OTA_COLLECT, 51, remaining))
        // The newest debt was settled externally: credit the older outstanding debt instead.
        assertSame(
            first,
            policy.creditable(
                folio,
                balance,
                payments,
                PaymentMethod.OTA_COLLECT,
                50,
                mapOf(first.id to 300L, second.id to 0L),
            ),
        )
        val beyond =
            fails(
                "BILLING_REFUND_EXCEEDS_OVERPAYMENT",
            ) { policy.creditable(folio, balance, payments, PaymentMethod.OTA_COLLECT, 301, remaining) }
        assertEquals(300L, beyond.params["overpayment"])
        // Never beyond the overpayment, and never on a method the folio was not settled with.
        val capped =
            fails("BILLING_REFUND_EXCEEDS_OVERPAYMENT") {
                policy.creditable(folio, FolioBalance(700, 750, 350), payments, PaymentMethod.OTA_COLLECT, 51, remaining)
            }
        assertEquals(50L, capped.params["overpayment"])
        fails("BILLING_REFUND_EXCEEDS_OVERPAYMENT") { policy.creditable(folio, balance, payments, PaymentMethod.DIRECT_BILL, 1, remaining) }
        fails(
            "BILLING_FOLIO_CLOSED",
        ) { policy.creditable(folio.close(FolioBalance(0, 0), now), balance, payments, PaymentMethod.OTA_COLLECT, 1, remaining) }
    }

    @Test fun `adjustments and cancellation follow the booking`() {
        policy.adjustable(folio, booking(BillingAccountStatus.CHECKED_OUT), emptyList(), 1)
        fails("BILLING_ADJUSTMENT_NOT_ALLOWED") { policy.adjustable(folio, booking(BillingAccountStatus.CANCELLED), emptyList(), 1) }
        assertTrue(policy.closesOnCancellation(FolioBalance(50, 50)))
        assertFalse(policy.closesOnCancellation(FolioBalance(50, 60)))
        assertTrue(policy.closesAfterSettlement(booking(BillingAccountStatus.CANCELLED), FolioBalance(0, 0)))
        assertFalse(policy.closesAfterSettlement(booking(BillingAccountStatus.CHECKED_IN), FolioBalance(0, 0)))
        // A no-show's folio closes like a cancellation once its deposit is refunded.
        assertTrue(policy.closesAfterSettlement(booking(BillingAccountStatus.NO_SHOW), FolioBalance(0, 0)))
        assertFalse(policy.closesAfterSettlement(booking(BillingAccountStatus.NO_SHOW), FolioBalance(0, 10)))
    }
}
