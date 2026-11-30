package com.diid.stayflow.finance

import com.diid.stayflow.finance.domain.exception.FinanceFailure
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.CashGroup
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtAgingBucket
import com.diid.stayflow.finance.domain.model.DebtContact
import com.diid.stayflow.finance.domain.model.DebtKind
import com.diid.stayflow.finance.domain.model.DebtPatch
import com.diid.stayflow.finance.domain.model.DebtReminderStage
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.model.DebtStatus
import com.diid.stayflow.finance.domain.model.FieldChange
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.Executable
import java.time.Instant
import java.time.LocalDate

class FinanceDebtDomainTest {
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val today = LocalDate.parse("2026-09-25")
    private val actor = FinanceActorRef("OWNER", "owner-1")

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

    private fun debt(
        kind: DebtKind = DebtKind.AP,
        total: Long = 1_000_000,
        source: DebtSource? = null,
        dueDate: LocalDate? = today,
    ) = Debt.open("debt-1", "acc-1", "CN26-0001", kind, null, source, " Supplier A ", total, dueDate, null, actor, now)

    private fun receivable(contact: DebtContact = DebtContact.NONE) =
        Debt.open("d", "acc-1", "CN26-0001", DebtKind.AR, null, null, "Acme", 10, null, null, actor, now, contact = contact)

    @Test fun `a settlement's cash line names the debt code then the payment reference and note`() {
        assertEquals("CN26-0001", debt().settlementNote(null, " "))
        assertEquals("CN26-0001 · UNC-778 · Tra dot 1", debt().settlementNote(" UNC-778 ", "Tra dot 1"))
        assertEquals("CN26-0001 · Tra dot 1", debt().settlementNote(null, "Tra dot 1"))
        assertEquals(500, debt().settlementNote("R".repeat(120), "n".repeat(500)).length)
    }

    @Test fun `status follows settled against total`() {
        assertEquals(DebtStatus.OPEN, DebtStatus.of(100, 0))
        assertEquals(DebtStatus.PARTIAL, DebtStatus.of(100, 1))
        assertEquals(DebtStatus.SETTLED, DebtStatus.of(100, 100))
    }

    @Test fun `aging buckets count days past due and treat not yet due or no due date as current`() {
        assertEquals(DebtAgingBucket.CURRENT, DebtAgingBucket.of(null, today))
        assertEquals(DebtAgingBucket.CURRENT, DebtAgingBucket.of(today.plusDays(10), today))
        assertEquals(DebtAgingBucket.CURRENT, DebtAgingBucket.of(today, today))
        assertEquals(DebtAgingBucket.DAYS_1_30, DebtAgingBucket.of(today.minusDays(1), today))
        assertEquals(DebtAgingBucket.DAYS_1_30, DebtAgingBucket.of(today.minusDays(30), today))
        assertEquals(DebtAgingBucket.DAYS_31_60, DebtAgingBucket.of(today.minusDays(31), today))
        assertEquals(DebtAgingBucket.DAYS_31_60, DebtAgingBucket.of(today.minusDays(60), today))
        assertEquals(DebtAgingBucket.DAYS_61_90, DebtAgingBucket.of(today.minusDays(61), today))
        assertEquals(DebtAgingBucket.DAYS_61_90, DebtAgingBucket.of(today.minusDays(90), today))
        assertEquals(DebtAgingBucket.OVER_90, DebtAgingBucket.of(today.minusDays(91), today))
        assertEquals(listOf("current", "1-30", "31-60", "61-90", "90+"), DebtAgingBucket.entries.map { it.label })
    }

    @Test fun `settlements post AR as cash in and AP as supplier cash out`() {
        assertEquals(CashDirection.IN to CashGroup.OTHER_IN, DebtKind.AR.settlementDirection to DebtKind.AR.settlementGroup)
        assertEquals(CashDirection.OUT to CashGroup.SUPPLIER, DebtKind.AP.settlementDirection to DebtKind.AP.settlementGroup)
    }

    @Test fun `opening validates party total and supplier link`() {
        val opened = debt()
        assertEquals("Supplier A", opened.partyName)
        assertEquals(DebtStatus.OPEN, opened.status)
        assertEquals(0, opened.version)
        assertEquals(1_000_000, opened.remaining)
        fails("FINANCE_INVALID_INPUT", "total") { debt(total = 0) }
        fails("FINANCE_INVALID_INPUT", "partyName") {
            Debt.open("d", "acc-1", "CN26-0001", DebtKind.AR, null, null, " ", 10, null, null, actor, now)
        }
        fails("FINANCE_INVALID_INPUT", "supplierId") {
            Debt.open("d", "acc-1", "CN26-0001", DebtKind.AR, "sup-1", null, "A", 10, null, null, actor, now)
        }
    }

    @Test fun `settling moves open to partial to settled and bumps the version`() {
        val partial = debt().settle(400_000, now)
        assertEquals(DebtStatus.PARTIAL, partial.status)
        assertEquals(600_000, partial.remaining)
        assertEquals(1, partial.version)
        val settled = partial.settle(600_000, now)
        assertEquals(DebtStatus.SETTLED, settled.status)
        assertEquals(0, settled.remaining)
        assertEquals(2, settled.version)
    }

    @Test fun `settling rejects zero and amounts above the remaining balance`() {
        fails("FINANCE_INVALID_INPUT", "amount") { debt().settle(0, now) }
        val failure = fails("FINANCE_SETTLE_EXCEEDS_BALANCE") { debt().settle(400_000, now).settle(600_001, now) }
        assertEquals(600_000L, failure.params["remaining"])
        fails("FINANCE_SETTLE_EXCEEDS_BALANCE") { debt().settle(1_000_000, now).settle(1, now) }
    }

    @Test fun `update checks version and keeps total at or above settled`() {
        val partial = debt().settle(400_000, now)
        fails("FINANCE_STALE_VERSION") { partial.update(DebtPatch(total = 500_000), 0, now) }
        fails("FINANCE_DEBT_TOTAL_BELOW_SETTLED") { partial.update(DebtPatch(total = 399_999), 1, now) }
        fails("FINANCE_INVALID_INPUT", "total") { debt().update(DebtPatch(total = 0), 0, now) }
        val lowered = partial.update(DebtPatch(total = 400_000), 1, now)
        assertEquals(DebtStatus.SETTLED, lowered.status)
        assertEquals(2, lowered.version)
    }

    @Test fun `update keeps absent fields and clears explicit nulls`() {
        val noted = debt().update(DebtPatch(note = FieldChange("first")), 0, now)
        val kept = noted.update(DebtPatch(partyName = "B"), 1, now)
        assertEquals("B", kept.partyName)
        assertEquals("first", kept.note)
        assertEquals(today, kept.dueDate)
        val cleared = kept.update(DebtPatch(dueDate = FieldChange(null), note = FieldChange(null)), 2, now)
        assertNull(cleared.dueDate)
        assertNull(cleared.note)
    }

    @Test fun `a contact is optional trimmed and bounded and its email follows the supplier rule`() {
        assertEquals(DebtContact.NONE, receivable().contact)
        val opened = receivable(DebtContact.of(" Chị Lan ", " 0905 123 456 ", " ketoan@abc.vn "))
        assertEquals(DebtContact("Chị Lan", "0905 123 456", "ketoan@abc.vn"), opened.contact)
        assertEquals(DebtContact.NONE, DebtContact.of(" ", "", null))
        fails("FINANCE_INVALID_INPUT", "contactEmail") { DebtContact.of(null, null, "not an address") }
        fails("FINANCE_INVALID_INPUT", "contactEmail") { DebtContact.of(null, null, "a b@c.vn") }
        fails("FINANCE_INVALID_INPUT", "contactName") { DebtContact.of("n".repeat(161), null, null) }
        fails("FINANCE_INVALID_INPUT", "contactPhone") { DebtContact.of(null, "9".repeat(41), null) }
        fails("FINANCE_INVALID_INPUT", "contactEmail") { DebtContact.of(null, null, "a".repeat(250) + "@b.vn") }
        assertEquals("9".repeat(40), DebtContact.of(null, "9".repeat(40), null).phone)
    }

    @Test fun `update keeps absent contact parts replaces typed ones and clears explicit nulls`() {
        val opened = receivable(DebtContact.of("Chị Lan", "0905123456", "ketoan@abc.vn"))
        val kept = opened.update(DebtPatch(note = FieldChange("x")), 0, now)
        assertEquals(opened.contact, kept.contact)
        val phoned = kept.update(DebtPatch(contactPhone = FieldChange(" 0911 000 111 ")), 1, now)
        assertEquals(DebtContact("Chị Lan", "0911 000 111", "ketoan@abc.vn"), phoned.contact)
        val cleared = phoned.update(DebtPatch(contactName = FieldChange(null), contactEmail = FieldChange(" ")), 2, now)
        assertEquals(DebtContact(null, "0911 000 111", null), cleared.contact)
        fails("FINANCE_INVALID_INPUT", "contactEmail") { cleared.update(DebtPatch(contactEmail = FieldChange("nope")), 3, now) }
    }

    @Test fun `document debts keep their document total and are voided by the document`() {
        val sourced = debt(source = DebtSource("INVENTORY_DOCUMENT", "doc-1"))
        fails("FINANCE_CONFLICT") { sourced.update(DebtPatch(total = 5), 0, now) }
        assertEquals("C", sourced.update(DebtPatch(partyName = "C"), 0, now).partyName)
        fails("FINANCE_CONFLICT") { sourced.void(0, false, now) }
        assertEquals(DebtStatus.VOID, sourced.void(null, true, now).status)
    }

    @Test fun `a folio receivable links its booking and a credit lowers what is owed`() {
        val folio = DebtSource("FOLIO_PAYMENT", "pay-1")
        val ar = Debt.open("debt-1", "acc-1", "CN26-0001", DebtKind.AR, null, folio, "Agoda", 1_000, null, "BK-1", actor, now, "bk-1")
        assertEquals("bk-1", ar.bookingId)
        fails("FINANCE_INVALID_INPUT", "bookingId") {
            Debt.open("d", "acc-1", "CN26-0001", DebtKind.AP, null, null, "A", 10, null, null, actor, now, "bk-1")
        }
        val lowered = ar.credit(400, now)
        assertEquals(600, lowered.total)
        assertEquals(DebtStatus.OPEN, lowered.status)
        // Credited in full before any settlement: nothing is owed any more.
        assertEquals(DebtStatus.VOID, ar.credit(1_000, now).status)
        // What was already collected stays; the credit takes at most what is still owed.
        val partial = ar.settle(700, now)
        assertEquals(300L, fails("FINANCE_DEBT_CREDIT_EXCEEDS_REMAINING") { partial.credit(301, now) }.params["remaining"])
        val settled = partial.credit(300, now)
        assertEquals(700, settled.total)
        assertEquals(DebtStatus.SETTLED, settled.status)
        fails("FINANCE_INVALID_INPUT", "amount") { ar.credit(0, now) }
        fails("FINANCE_CONFLICT") { debt(kind = DebtKind.AR).credit(1, now) }
        fails("FINANCE_CONFLICT") { ar.credit(1_000, now).credit(1, now) }
    }

    private fun guestDebt(total: Long = 100) =
        Debt.open(
            "d",
            "acc-1",
            "CN26-0001",
            DebtKind.AR,
            null,
            DebtSource("FOLIO_PAYMENT", "payment-1"),
            "Nguyen Van A",
            total,
            null,
            null,
            actor,
            now,
            "booking-1",
            DebtContact("Nguyen Van A", "0909", "a@example.test"),
            personalContact = true,
        )

    @Test fun `a guest's contact stays while the debt is owed and goes when it is settled`() {
        val partial = guestDebt().settle(40, now)
        assertEquals("0909", partial.contact.phone)
        val settled = partial.settle(60, now)
        assertEquals(DebtStatus.SETTLED, settled.status)
        assertEquals(DebtContact.NONE, settled.contact)
        assertEquals("Nguyen Van A", settled.partyName)
        assertEquals(DebtContact.NONE, settled.update(DebtPatch(contactPhone = FieldChange("0808")), settled.version, now).contact)
    }

    @Test fun `a guest's contact goes when the debt is voided or credited away and stays through a partial credit`() {
        assertEquals(DebtContact.NONE, guestDebt().void(0, byOwner = true, now).contact)
        val voided = guestDebt().credit(100, now)
        assertEquals(DebtStatus.VOID, voided.status)
        assertEquals(DebtContact.NONE, voided.contact)
        assertEquals("0909", guestDebt().credit(40, now).contact.phone)
        // Crediting all that is left of a part-paid debt finishes it as settled.
        assertEquals(DebtContact.NONE, guestDebt().settle(40, now).credit(60, now).contact)
    }

    @Test fun `refunding collected money never brings a settled guest debt or its contact back`() {
        val settled = guestDebt().settle(100, now)
        val partly = settled.refundSettled(30, now)
        assertEquals(DebtStatus.SETTLED, partly.status)
        assertEquals(DebtContact.NONE, partly.contact)
        val refunded = partly.refundSettled(70, now)
        assertEquals(DebtStatus.VOID, refunded.status)
        assertEquals(DebtContact.NONE, refunded.contact)
    }

    @Test fun `a contact the desk typed outlives the debt`() {
        val contact = DebtContact("Acme", "0909", "ar@acme.test")
        assertEquals(contact, receivable(contact).settle(10, now).contact)
    }

    @Test fun `a contact copied from a guest leaves out what it cannot keep and never fails`() {
        val fit = DebtContact.usable(" A ", " 0909 ", " a@example.test ")
        assertEquals(DebtContact("A", "0909", "a@example.test"), fit)
        assertEquals(DebtContact(null, "0909", null), DebtContact.usable(null, "0909", "not an email"))
        assertEquals(DebtContact(null, null, null), DebtContact.usable("N".repeat(161), "9".repeat(41), "a".repeat(250) + "@b.test"))
        assertEquals(DebtContact.NONE, DebtContact.usable(" ", "", null))
    }

    @Test fun `only unpaid debts can be voided and a void debt is frozen`() {
        fails("FINANCE_DEBT_HAS_SETTLEMENT") { debt().settle(1, now).void(1, false, now) }
        fails("FINANCE_STALE_VERSION") { debt().void(3, false, now) }
        val void = debt().void(0, false, now)
        assertEquals(DebtStatus.VOID, void.status)
        assertEquals(0, void.remaining)
        fails("FINANCE_CONFLICT") { void.void(null, false, now) }
        fails("FINANCE_CONFLICT") { void.settle(1, now) }
        fails("FINANCE_CONFLICT") { void.update(DebtPatch(partyName = "x"), 1, now) }
    }

    @Test fun `a payable is reminded the day before it falls due and once it is overdue`() {
        val due = LocalDate.parse("2026-11-09")
        assertNull(DebtReminderStage.of(due, due.minusDays(2)))
        assertEquals(DebtReminderStage.DUE_SOON, DebtReminderStage.of(due, due.minusDays(1)))
        assertEquals(DebtReminderStage.DUE_SOON, DebtReminderStage.of(due, due))
        assertEquals(DebtReminderStage.OVERDUE, DebtReminderStage.of(due, due.plusDays(1)))
        assertEquals(DebtReminderStage.OVERDUE, DebtReminderStage.of(due, due.plusDays(90)))
    }

    @Test fun `only an unpaid supplier payable with a due date is reminded`() {
        val due = today.plusDays(1)
        assertEquals(DebtReminderStage.DUE_SOON, debt(dueDate = due).reminderStage(today))
        assertEquals(DebtReminderStage.DUE_SOON, debt(dueDate = due).settle(1, now).reminderStage(today))
        assertNull(debt(dueDate = due).settle(1_000_000, now).reminderStage(today))
        assertNull(debt(dueDate = due).void(0, false, now).reminderStage(today))
        assertNull(debt(dueDate = null).reminderStage(today))
        assertNull(debt(kind = DebtKind.AR, dueDate = due).reminderStage(today))
    }

    @Test fun `a reminder id is one per payable, stage and due date`() {
        val first = debt(dueDate = LocalDate.parse("2026-11-09"))
        assertEquals("debt-due:debt-1:DUE_SOON:2026-11-09", first.reminderEventId(DebtReminderStage.DUE_SOON))
        assertEquals("debt-due:debt-1:OVERDUE:2026-11-09", first.reminderEventId(DebtReminderStage.OVERDUE))
        assertEquals(
            "debt-due:debt-1:DUE_SOON:2026-11-16",
            debt(dueDate = LocalDate.parse("2026-11-16")).reminderEventId(DebtReminderStage.DUE_SOON),
        )
    }
}
