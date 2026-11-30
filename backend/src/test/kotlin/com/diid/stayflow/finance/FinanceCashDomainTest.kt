package com.diid.stayflow.finance

import com.diid.stayflow.finance.domain.exception.FinanceFailure
import com.diid.stayflow.finance.domain.exception.FinanceFailureKind
import com.diid.stayflow.finance.domain.model.CashCloseMethod
import com.diid.stayflow.finance.domain.model.CashDenominations
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashEntryRef
import com.diid.stayflow.finance.domain.model.CashEntryStatus
import com.diid.stayflow.finance.domain.model.CashGroup
import com.diid.stayflow.finance.domain.model.CashIdempotency
import com.diid.stayflow.finance.domain.model.CashRefType
import com.diid.stayflow.finance.domain.model.CashShift
import com.diid.stayflow.finance.domain.model.CashShiftMode
import com.diid.stayflow.finance.domain.model.CashShiftSettings
import com.diid.stayflow.finance.domain.model.CashShiftStatus
import com.diid.stayflow.finance.domain.model.CashTally
import com.diid.stayflow.finance.domain.model.FinanceAccommodation
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.model.PaymentMethod
import com.diid.stayflow.finance.domain.service.CashShiftPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.Executable
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

class FinanceCashDomainTest {
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val today = LocalDate.parse("2026-09-25")
    private val actor = FinanceActorRef("STAFF", "staff-1")
    private val policy = CashShiftPolicy()

    private fun fails(
        code: String,
        field: String? = null,
        block: Executable,
    ): FinanceFailure {
        val failure = assertThrows(FinanceFailure::class.java, block)
        assertEquals(code, failure.code, failure.message)
        field?.let { assertEquals(it, failure.params["field"], failure.message) }
        return failure
    }

    private fun shift(
        mode: CashShiftMode = CashShiftMode.DAILY,
        date: LocalDate = today,
        opening: Long = 1_000_000,
    ) = CashShift.open("shift-1", "acc-1", mode, date, 1, opening, null, actor, now)

    private fun entry(
        method: PaymentMethod = PaymentMethod.CASH,
        ref: CashEntryRef? = null,
    ) = CashEntry.record(
        "entry-1",
        "acc-1",
        "shift-1",
        today,
        CashDirection.IN,
        CashGroup.OTHER_IN,
        50_000,
        method,
        ref,
        " note ",
        null,
        actor,
        now,
    )

    @Test fun `business date follows the accommodation time zone`() {
        val late = Instant.parse("2026-09-24T18:30:00Z")
        assertEquals(LocalDate.parse("2026-09-25"), FinanceAccommodation("acc-1", ZoneId.of("Asia/Ho_Chi_Minh"), true).today(late))
        assertEquals(LocalDate.parse("2026-09-24"), FinanceAccommodation("acc-1", ZoneId.of("UTC"), true).today(late))
    }

    @Test fun `denominations accept the VND note series and sum counted cash`() {
        // R5-08: the 500 and 200 notes are legal tender and 8% VAT leaves hundreds in a bill.
        val notes = CashDenominations.of(mapOf("500000" to 2, "20000" to 3, "1000" to 0, "500" to 1, "200" to 2))
        assertEquals(1_060_900, notes.total)
        assertEquals(listOf(500_000L, 20_000L, 1_000L, 500L, 200L), notes.counts.keys.toList())
        for (key in listOf("300000", "0500000", "abc", "-1000", "5000000000", "100")) {
            val failure = fails("FINANCE_INVALID_DENOMINATION") { CashDenominations.of(mapOf(key to 1)) }
            assertEquals(key, failure.params["denomination"])
        }
        fails("FINANCE_INVALID_INPUT", "countedDenominations") { CashDenominations.of(mapOf("1000" to -1)) }
    }

    @Test fun `expected cash is opening plus cash in minus cash out`() {
        assertEquals(1_150_000, shift().expected(CashTally(200_000, 50_000, 5)))
        assertEquals(1_000_000, shift().expected(CashTally.EMPTY))
    }

    @Test fun `opening rejects negative cash and OFF mode`() {
        fails("FINANCE_INVALID_INPUT", "openingCash") { shift(opening = -1) }
        fails("FINANCE_INVALID_INPUT") { shift(mode = CashShiftMode.OFF) }
    }

    @Test fun `manual close counts notes and records the variance`() {
        val closed =
            shift().close(
                CashCloseMethod.MANUAL,
                CashDenominations.of(mapOf("500000" to 2, "100000" to 1)),
                "short 50k",
                CashTally(200_000, 50_000, 3),
                FinanceActorRef("OWNER", "owner-1"),
                now.plusSeconds(60),
            )
        assertEquals(CashShiftStatus.CLOSED, closed.status)
        assertEquals(1_150_000, closed.expectedCash)
        assertEquals(1_100_000, closed.countedCash)
        assertEquals(-50_000, closed.variance)
        assertEquals("short 50k", closed.handoverNote)
        assertEquals("owner-1", closed.closedBy!!.id)
    }

    @Test fun `a variance without a note is refused while a balanced count needs none`() {
        val tally = CashTally(0, 0, 0)
        fails("FINANCE_VARIANCE_NOTE_REQUIRED") {
            shift().close(CashCloseMethod.MANUAL, CashDenominations.of(mapOf("500000" to 1)), "  ", tally, actor, now)
        }
        val balanced = shift().close(CashCloseMethod.MANUAL, CashDenominations.of(mapOf("500000" to 2)), null, tally, actor, now)
        assertEquals(0, balanced.variance)
    }

    @Test fun `quick close trusts the system and never counts notes`() {
        val closed = shift().close(CashCloseMethod.QUICK_SYSTEM, null, null, CashTally(10_000, 0, 1), actor, now)
        assertEquals(1_010_000, closed.countedCash)
        assertEquals(0, closed.variance)
        assertNull(closed.countedDenominations)
        fails("FINANCE_INVALID_INPUT", "countedDenominations") {
            shift().close(CashCloseMethod.QUICK_SYSTEM, CashDenominations.of(mapOf("1000" to 1)), null, CashTally.EMPTY, actor, now)
        }
        fails("FINANCE_INVALID_INPUT", "countedDenominations") {
            shift().close(CashCloseMethod.MANUAL, null, null, CashTally.EMPTY, actor, now)
        }
    }

    @Test fun `negative ledger cash requires an actual count and an explained variance`() {
        val tally = CashTally(0, 100_000, 1)
        val emptyDrawer = shift(opening = 0)
        fails("FINANCE_NEGATIVE_CASH_REQUIRES_COUNT") {
            emptyDrawer.close(CashCloseMethod.QUICK_SYSTEM, null, null, tally, actor, now)
        }
        fails("FINANCE_VARIANCE_NOTE_REQUIRED") {
            emptyDrawer.close(CashCloseMethod.MANUAL, CashDenominations.of(emptyMap()), null, tally, actor, now)
        }
        val closed =
            emptyDrawer.close(
                CashCloseMethod.MANUAL,
                CashDenominations.of(emptyMap()),
                "Receipt reversed after payout",
                tally,
                actor,
                now,
            )
        assertEquals(-100_000, closed.expectedCash)
        assertEquals(0, closed.countedCash)
        assertEquals(100_000, closed.variance)
    }

    @Test fun `handover shifts close manually with a handover note`() {
        val handover = shift(CashShiftMode.HANDOVER)
        val notes = CashDenominations.of(mapOf("500000" to 2))
        fails("FINANCE_HANDOVER_MANUAL_CLOSE_REQUIRED") {
            handover.close(CashCloseMethod.QUICK_SYSTEM, null, "note", CashTally.EMPTY, actor, now)
        }
        fails("FINANCE_INVALID_INPUT", "handoverNote") { handover.close(CashCloseMethod.MANUAL, notes, null, CashTally.EMPTY, actor, now) }
        assertEquals("to B", handover.close(CashCloseMethod.MANUAL, notes, "to B", CashTally.EMPTY, actor, now).handoverNote)
    }

    @Test fun `a closed shift cannot be closed again`() {
        val closed = shift().close(CashCloseMethod.QUICK_SYSTEM, null, null, CashTally.EMPTY, actor, now)
        fails("FINANCE_SHIFT_NOT_OPEN") { closed.close(CashCloseMethod.QUICK_SYSTEM, null, null, CashTally.EMPTY, actor, now) }
    }

    @Test fun `the cash day of a business date runs until its close time the next morning`() {
        val hotel = FinanceAccommodation("acc-1", ZoneId.of("Asia/Ho_Chi_Minh"), true)
        val sixAm = CashShiftSettings(CashShiftMode.DAILY, LocalTime.of(6, 0))
        // 05:59 and 06:00 on 2026-09-26 in Ho Chi Minh City.
        assertEquals(today, sixAm.cashDate(hotel, Instant.parse("2026-09-25T22:59:00Z")))
        assertEquals(today.plusDays(1), sixAm.cashDate(hotel, Instant.parse("2026-09-25T23:00:00Z")))
        assertEquals(today, sixAm.cashDate(hotel, now))
        // Closing at midnight keeps the calendar date.
        val midnight = CashShiftSettings(CashShiftMode.DAILY, LocalTime.MIDNIGHT)
        assertEquals(today.plusDays(1), midnight.cashDate(hotel, Instant.parse("2026-09-25T17:00:00Z")))
        assertEquals(today, midnight.cashDate(hotel, Instant.parse("2026-09-25T16:59:59Z")))
    }

    @Test fun `a business day can be closed from its close time the next morning and from no earlier`() {
        val hotel = FinanceAccommodation("acc-1", ZoneId.of("Asia/Ho_Chi_Minh"), true)
        val sixAm = CashShiftSettings(CashShiftMode.DAILY, LocalTime.of(6, 0))
        val from = sixAm.closableFrom(today, hotel)
        // 06:00 on the next morning in Ho Chi Minh City.
        assertEquals(Instant.parse("2026-09-25T23:00:00Z"), from)
        // The close guard is the cash date: the day is closable exactly when the cash date has moved past it.
        assertEquals(today, sixAm.cashDate(hotel, from.minusSeconds(1)))
        assertEquals(today.plusDays(1), sixAm.cashDate(hotel, from))
        // Without cashier shifts the day still turns at midnight, hotel time.
        val midnight = CashShiftSettings(CashShiftMode.OFF, LocalTime.MIDNIGHT)
        assertEquals(Instant.parse("2026-09-25T17:00:00Z"), midnight.closableFrom(today, hotel))
    }

    @Test fun `a cash payout may take at most what the drawer holds`() {
        val tally = CashTally(200_000, 50_000, 3)
        shift().requireCashFor(1_150_000, tally)
        val short = fails("FINANCE_SHIFT_CASH_INSUFFICIENT") { shift().requireCashFor(1_150_001, tally) }
        assertEquals(1_150_000L, short.params["available"])
        // A drawer already short (a reversal took more than it held) reports nothing available.
        val empty = fails("FINANCE_SHIFT_CASH_INSUFFICIENT") { shift(opening = 0).requireCashFor(1, CashTally(0, 10_000, 1)) }
        assertEquals(0L, empty.params["available"])
    }

    @Test fun `a shift open from an earlier business date is overdue`() {
        assertFalse(shift().overdue(today))
        assertTrue(shift(date = today.minusDays(1)).overdue(today))
        assertFalse(
            shift(date = today.minusDays(1)).close(CashCloseMethod.QUICK_SYSTEM, null, null, CashTally.EMPTY, actor, now).overdue(today),
        )
    }

    @Test fun `shift gate follows mode open shift and method`() {
        val open = shift()
        val overdue = shift(date = today.minusDays(1))
        assertNull(policy.attach(CashShiftMode.OFF, null, PaymentMethod.CASH, today))
        fails("FINANCE_SHIFT_REQUIRED") { policy.attach(CashShiftMode.DAILY, null, PaymentMethod.CASH, today) }
        assertNull(policy.attach(CashShiftMode.DAILY, null, PaymentMethod.CARD, today))
        fails("FINANCE_SHIFT_OVERDUE") { policy.attach(CashShiftMode.HANDOVER, overdue, PaymentMethod.CASH, today) }
        assertNull(policy.attach(CashShiftMode.HANDOVER, overdue, PaymentMethod.BANK_TRANSFER, today))
        assertEquals("shift-1", policy.attach(CashShiftMode.DAILY, open, PaymentMethod.CASH, today))
        assertEquals("shift-1", policy.attach(CashShiftMode.HANDOVER, open, PaymentMethod.EWALLET, today))
    }

    @Test fun `an open shift keeps its mode at open until it closes whatever the current mode`() {
        val daily = shift()
        val handover = shift(mode = CashShiftMode.HANDOVER)
        // Turned OFF while a shift is open: the shift still takes every line, cash or not.
        assertEquals("shift-1", policy.attach(CashShiftMode.OFF, daily, PaymentMethod.CASH, today))
        assertEquals("shift-1", policy.attach(CashShiftMode.OFF, handover, PaymentMethod.CARD, today))
        // Switched between DAILY and HANDOVER: the open shift is unchanged.
        assertEquals("shift-1", policy.attach(CashShiftMode.HANDOVER, daily, PaymentMethod.CASH, today))
        assertEquals("shift-1", policy.attach(CashShiftMode.DAILY, handover, PaymentMethod.CASH, today))
        // A shift left open from an earlier date still blocks cash after the mode turns OFF.
        fails("FINANCE_SHIFT_OVERDUE") { policy.attach(CashShiftMode.OFF, shift(date = today.minusDays(1)), PaymentMethod.CASH, today) }
        // Turned ON with no shift open: the new mode applies, so cash waits for the next shift.
        fails("FINANCE_SHIFT_REQUIRED") { policy.attach(CashShiftMode.HANDOVER, null, PaymentMethod.CASH, today) }
        assertNull(policy.attach(CashShiftMode.DAILY, null, PaymentMethod.EWALLET, today))
    }

    @Test fun `next sequence enforces mode and the one open shift`() {
        fails("FINANCE_SHIFT_MODE_OFF") { policy.nextSequence(CashShiftMode.OFF, null, null) }
        fails("FINANCE_SHIFT_ALREADY_OPEN") { policy.nextSequence(CashShiftMode.HANDOVER, shift(), null) }
        assertEquals(1, policy.nextSequence(CashShiftMode.DAILY, null, null))
        fails("FINANCE_DAILY_SHIFT_ALREADY_CLOSED") { policy.nextSequence(CashShiftMode.DAILY, null, 1) }
        assertEquals(1, policy.nextSequence(CashShiftMode.HANDOVER, null, null))
        assertEquals(4, policy.nextSequence(CashShiftMode.HANDOVER, null, 3))
    }

    @Test fun `recording validates amount and never creates reversal lines directly`() {
        assertEquals("note", entry().note)
        fails("FINANCE_INVALID_INPUT", "amount") {
            CashEntry.record(
                "e",
                "acc-1",
                null,
                today,
                CashDirection.IN,
                CashGroup.OTHER_IN,
                0,
                PaymentMethod.CASH,
                null,
                null,
                null,
                actor,
                now,
            )
        }
        fails("FINANCE_INVALID_INPUT", "refType") { entry(ref = CashEntryRef(CashRefType.CASH_ENTRY_VOID, "x")) }
        fails("FINANCE_INVALID_INPUT", "refId") { CashEntryRef(CashRefType.TASK, " ") }
    }

    @Test fun `a manual line takes only a group no other flow owns in its own direction`() {
        val owned = listOf(CashGroup.ROOM_PAYMENT, CashGroup.DEPOSIT, CashGroup.REFUND, CashGroup.SERVICE, CashGroup.SUPPLIER)
        for (group in owned) {
            for (direction in CashDirection.entries) fails("FINANCE_GROUP_OWNED", "group") { group.requireManual(direction) }
        }
        val manual =
            mapOf(
                CashGroup.OTHER_IN to CashDirection.IN,
                CashGroup.OTHER_OUT to CashDirection.OUT,
                CashGroup.UTILITY to CashDirection.OUT,
                CashGroup.SALARY to CashDirection.OUT,
            )
        assertEquals(CashGroup.entries.toSet(), owned.toSet() + manual.keys)
        for ((group, direction) in manual) {
            group.requireManual(direction)
            val wrong = fails("FINANCE_GROUP_DIRECTION_MISMATCH", "direction") { group.requireManual(direction.reversed()) }
            assertEquals(direction.name, wrong.params["expected"])
        }
    }

    @Test fun `void marks the original and appends an opposite line in the current shift`() {
        val (voided, reversal) = entry().void(" wrong amount ", false, "entry-2", "shift-2", today.plusDays(1), actor, now.plusSeconds(5))
        assertEquals(CashEntryStatus.VOID, voided.status)
        assertEquals("wrong amount", voided.voidReason)
        assertEquals("shift-1", voided.shiftId)
        assertEquals(CashDirection.OUT, reversal.direction)
        assertEquals(CashGroup.OTHER_IN, reversal.group)
        assertEquals(50_000, reversal.amount)
        assertEquals(PaymentMethod.CASH, reversal.method)
        assertEquals("entry-1", reversal.voidOfId)
        assertEquals(CashEntryRef(CashRefType.CASH_ENTRY_VOID, "entry-1"), reversal.ref)
        assertEquals("shift-2", reversal.shiftId)
        assertEquals(today.plusDays(1), reversal.businessDate)
        assertEquals(CashEntryStatus.POSTED, reversal.status)
    }

    @Test fun `void requires a reason and refuses void lines reversals and owned lines`() {
        fails("FINANCE_INVALID_INPUT", "reason") { entry().void(" ", false, "e2", null, today, actor, now) }
        val (voided, reversal) = entry().void("r", false, "e2", null, today, actor, now)
        fails("FINANCE_ENTRY_ALREADY_VOID") { voided.void("again", false, "e3", null, today, actor, now) }
        fails("FINANCE_ENTRY_ALREADY_VOID") { reversal.void("again", false, "e3", null, today, actor, now) }
        for (type in listOf(CashRefType.PAYMENT, CashRefType.DEBT_SETTLEMENT, CashRefType.SERVICE_ORDER)) {
            val owned = entry(ref = CashEntryRef(type, "doc-1"))
            fails("FINANCE_ENTRY_OWNED") { owned.void("r", false, "e2", null, today, actor, now) }
            assertEquals(CashEntryStatus.VOID, owned.void("refund", true, "e2", null, today, actor, now).first.status)
        }
        val task = entry(ref = CashEntryRef(CashRefType.TASK, "task-1"))
        assertEquals(CashEntryStatus.VOID, task.void("r", false, "e2", null, today, actor, now).first.status)
    }

    @Test fun `idempotency keys bind one request body`() {
        val key = CashIdempotency("key-1", "abc")
        key.requireSameRequest(CashIdempotency("key-1", "abc"))
        fails("FINANCE_IDEMPOTENCY_CONFLICT") { key.requireSameRequest(CashIdempotency("key-1", "def")) }
        fails("FINANCE_INVALID_INPUT", "Idempotency-Key") { CashIdempotency(" ", "abc") }
        fails("FINANCE_INVALID_INPUT", "Idempotency-Key") { CashIdempotency("k".repeat(CashIdempotency.MAX_KEY + 1), "abc") }
        assertEquals(
            FinanceFailureKind.CONFLICT,
            fails("FINANCE_IDEMPOTENCY_CONFLICT") { key.requireSameRequest(CashIdempotency("k", "x")) }.kind,
        )
    }
}
