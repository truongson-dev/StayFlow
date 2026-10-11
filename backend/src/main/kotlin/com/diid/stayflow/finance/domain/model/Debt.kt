package com.diid.stayflow.finance.domain.model

import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.exception.invalid
import com.diid.stayflow.finance.domain.exception.invalidField
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit

enum class DebtKind {
    AR,
    AP,
    ;

    /** AR settlements collect cash, AP settlements pay suppliers. */
    val settlementDirection get() = if (this == AR) CashDirection.IN else CashDirection.OUT
    val settlementGroup get() = if (this == AR) CashGroup.OTHER_IN else CashGroup.SUPPLIER
}

enum class DebtStatus {
    OPEN,
    PARTIAL,
    SETTLED,
    VOID,
    ;

    companion object {
        fun of(
            total: Long,
            settled: Long,
        ) = when {
            settled == 0L -> OPEN
            settled >= total -> SETTLED
            else -> PARTIAL
        }
    }
}

/**
 * Aging of the unpaid balance by days past the due date (B94): [CURRENT] is not yet due (due today or later, or no due
 * date), then 1–30, 31–60, 61–90 and over 90 days overdue, the standard AR aging columns.
 */
enum class DebtAgingBucket(
    val label: String,
) {
    CURRENT("current"),
    DAYS_1_30("1-30"),
    DAYS_31_60("31-60"),
    DAYS_61_90("61-90"),
    OVER_90("90+"),
    ;

    companion object {
        fun of(
            dueDate: LocalDate?,
            today: LocalDate,
        ): DebtAgingBucket {
            val days = dueDate?.let { ChronoUnit.DAYS.between(it, today) } ?: 0
            return when {
                days <= 0 -> CURRENT
                days <= 30 -> DAYS_1_30
                days <= 60 -> DAYS_31_60
                days <= 90 -> DAYS_61_90
                else -> OVER_90
            }
        }
    }
}

/**
 * The two reminders of a supplier payable: [DUE_SOON] from the day before its due date until the due date, [OVERDUE]
 * from the day after. Each is announced once per due date.
 */
enum class DebtReminderStage {
    DUE_SOON,
    OVERDUE,
    ;

    companion object {
        fun of(
            dueDate: LocalDate,
            today: LocalDate,
        ): DebtReminderStage? =
            when {
                today.isAfter(dueDate) -> OVERDUE
                !today.isBefore(dueDate.minusDays(1)) -> DUE_SOON
                else -> null
            }
    }
}

/** The document that opened a debt, e.g. an inventory receipt; such debts follow their document. */
data class DebtSource(
    val type: String,
    val id: String,
) {
    init {
        if (type.isBlank() || id.isBlank()) invalid("Debt source is incomplete")
    }
}

/** A requested field change; `null` for the wrapper means "keep". */
data class FieldChange<T>(
    val value: T,
)

data class DebtPatch(
    val partyName: String? = null,
    val total: Long? = null,
    val dueDate: FieldChange<LocalDate?>? = null,
    val note: FieldChange<String?>? = null,
    val contactName: FieldChange<String?>? = null,
    val contactPhone: FieldChange<String?>? = null,
    val contactEmail: FieldChange<String?>? = null,
)

/**
 * [personalContact] marks a contact copied from a guest's profile when a closed booking's balance moved here. It is kept
 * only until the debt finishes: a settled or void debt keeps its party name for the ledger and drops the person's contact.
 */
class Debt private constructor(
    val id: String,
    val accommodationId: String,
    val code: String,
    val kind: DebtKind,
    val supplierId: String?,
    val bookingId: String?,
    val source: DebtSource?,
    val partyName: String,
    val contact: DebtContact,
    val total: Long,
    val settled: Long,
    val dueDate: LocalDate?,
    val status: DebtStatus,
    val note: String?,
    val version: Long,
    val createdBy: FinanceActorRef?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val personalContact: Boolean,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || code.isBlank() || partyName.isBlank() || version < 0) invalid("Invalid debt")
        if (total < 0 || (total == 0L && (status != DebtStatus.VOID || source?.type != "FOLIO_PAYMENT")) || settled < 0 ||
            settled > total
        ) {
            invalid("Debt amounts are out of range")
        }
        if ((kind != DebtKind.AP && supplierId != null) || (kind != DebtKind.AR && bookingId != null)) {
            invalid("Supplier links AP and booking links AR only")
        }
        if (status != DebtStatus.VOID && status != DebtStatus.of(total, settled)) invalid("Debt status conflicts with its amounts")
    }

    /** Unpaid balance; a void debt owes nothing. */
    val remaining get() = if (status == DebtStatus.VOID) 0 else total - settled

    fun aging(today: LocalDate) = DebtAgingBucket.of(dueDate, today)

    /** The reminder owed at [today], the accommodation's date; only an unpaid supplier payable with a due date is reminded. */
    fun reminderStage(today: LocalDate): DebtReminderStage? =
        if (kind != DebtKind.AP || (status != DebtStatus.OPEN && status != DebtStatus.PARTIAL) || dueDate == null) {
            null
        } else {
            DebtReminderStage.of(dueDate, today)
        }

    /** One id per payable, stage and due date, so a stage is announced once and a moved due date announces again. */
    fun reminderEventId(stage: DebtReminderStage) = "debt-due:$id:${stage.name}:$dueDate"

    fun update(
        patch: DebtPatch,
        expectedVersion: Long,
        now: Instant,
    ): Debt {
        requireVersion(expectedVersion)
        requireActive()
        val total = patch.total ?: total
        if (source != null && total != this.total) conflict("A debt opened by a document follows that document's total")
        if (total < 1) invalidField("total", "Total must be at least 1")
        if (total < settled) conflict("Total must not be below the settled amount", "FINANCE_DEBT_TOTAL_BELOW_SETTLED")
        return copy(
            partyName = patch.partyName?.let { requiredText(it, "partyName", FinanceTextLimits.PARTY_NAME) } ?: partyName,
            contact = contact.revise(patch.contactName, patch.contactPhone, patch.contactEmail),
            total = total,
            dueDate = if (patch.dueDate != null) patch.dueDate.value else dueDate,
            note = if (patch.note != null) optionalText(patch.note.value, "note", FinanceTextLimits.NOTE) else note,
            status = DebtStatus.of(total, settled),
            now = now,
        )
    }

    /** Only an unpaid debt can be voided; a document-owned debt only by its document ([byOwner]). */
    fun void(
        expectedVersion: Long?,
        byOwner: Boolean,
        now: Instant,
    ): Debt {
        expectedVersion?.let(::requireVersion)
        requireActive()
        if (source != null && !byOwner) conflict("A debt opened by a document is voided with that document")
        if (settled > 0) conflict("A debt with settlements cannot be voided", "FINANCE_DEBT_HAS_SETTLEMENT")
        return copy(status = DebtStatus.VOID, now = now)
    }

    /** Note of a settlement's cash line: the debt code, then the payment reference and note, within the note limit. */
    fun settlementNote(
        reference: String?,
        note: String?,
    ): String =
        listOfNotNull(code, reference?.trim()?.ifEmpty { null }, note?.trim()?.ifEmpty { null })
            .joinToString(" · ")
            .take(FinanceTextLimits.NOTE)

    fun settle(
        amount: Long,
        now: Instant,
    ): Debt {
        requireActive()
        if (amount < 1) invalidField("amount", "Amount must be at least 1")
        if (amount > total - settled) {
            conflict("Amount exceeds the remaining balance", "FINANCE_SETTLE_EXCEEDS_BALANCE", mapOf("remaining" to total - settled))
        }
        val settled = settled + amount
        return copy(settled = settled, status = DebtStatus.of(total, settled), now = now)
    }

    /**
     * The document that opened this receivable no longer claims [amount] of it (a folio refund on account): the
     * total drops by it, and a debt credited in full before any settlement is void. What was already settled stays.
     */
    fun credit(
        amount: Long,
        now: Instant,
    ): Debt {
        requireActive()
        if (kind != DebtKind.AR || source == null) conflict("Only a receivable opened by a document is credited")
        if (amount < 1) invalidField("amount", "Amount must be at least 1")
        if (amount > total - settled) {
            conflict(
                "Amount exceeds what is still owed on the receivable",
                "FINANCE_DEBT_CREDIT_EXCEEDS_REMAINING",
                mapOf("remaining" to total - settled),
            )
        }
        if (settled == 0L && amount == total) return copy(status = DebtStatus.VOID, now = now)
        val total = total - amount
        return copy(total = total, status = DebtStatus.of(total, settled), now = now)
    }

    /** Corrects an amount already received without rewriting its original settlements. */
    fun refundSettled(
        amount: Long,
        now: Instant,
    ): Debt {
        requireActive()
        if (kind != DebtKind.AR || source?.type != "FOLIO_PAYMENT") conflict("Only a folio receivable supports this refund")
        if (amount < 1) invalidField("amount", "Amount must be at least 1")
        if (amount >
            settled
        ) {
            conflict("Amount exceeds collected receivable funds", "FINANCE_REFUND_EXCEEDS_SETTLED", mapOf("settled" to settled))
        }
        val newTotal = total - amount
        val newSettled = settled - amount
        return copy(
            total = newTotal,
            settled = newSettled,
            status = if (newTotal == 0L) DebtStatus.VOID else DebtStatus.of(newTotal, newSettled),
            now = now,
        )
    }

    private fun requireVersion(expected: Long) {
        if (expected != version) conflict("Debt changed; reload before editing", "FINANCE_STALE_VERSION")
    }

    private fun requireActive() {
        if (status == DebtStatus.VOID) conflict("Debt is void")
    }

    private fun copy(
        partyName: String = this.partyName,
        contact: DebtContact = this.contact,
        total: Long = this.total,
        settled: Long = this.settled,
        dueDate: LocalDate? = this.dueDate,
        note: String? = this.note,
        status: DebtStatus = this.status,
        now: Instant,
    ) = Debt(
        id,
        accommodationId,
        code,
        kind,
        supplierId,
        bookingId,
        source,
        partyName,
        if (personalContact && (status == DebtStatus.SETTLED || status == DebtStatus.VOID)) DebtContact.NONE else contact,
        total,
        settled,
        dueDate,
        status,
        note,
        version + 1,
        createdBy,
        createdAt,
        maxOf(now, updatedAt),
        personalContact,
    )

    companion object {
        fun open(
            id: String,
            accommodationId: String,
            code: String,
            kind: DebtKind,
            supplierId: String?,
            source: DebtSource?,
            partyName: String?,
            total: Long,
            dueDate: LocalDate?,
            note: String?,
            actor: FinanceActorRef?,
            now: Instant,
            bookingId: String? = null,
            contact: DebtContact = DebtContact.NONE,
            personalContact: Boolean = false,
        ): Debt {
            if (kind == DebtKind.AR && supplierId != null) invalidField("supplierId", "Only AP debts link a supplier")
            if (kind == DebtKind.AP && bookingId != null) invalidField("bookingId", "Only AR debts link a booking")
            if (total < 1) invalidField("total", "Total must be at least 1")
            return Debt(
                id,
                accommodationId,
                code,
                kind,
                supplierId,
                bookingId,
                source,
                requiredText(partyName, "partyName", FinanceTextLimits.PARTY_NAME),
                contact,
                total,
                0,
                dueDate,
                DebtStatus.OPEN,
                optionalText(note, "note", FinanceTextLimits.NOTE),
                0,
                actor,
                now,
                now,
                personalContact,
            )
        }

        fun rehydrate(
            id: String,
            accommodationId: String,
            code: String,
            kind: DebtKind,
            supplierId: String?,
            bookingId: String?,
            source: DebtSource?,
            partyName: String,
            contact: DebtContact,
            total: Long,
            settled: Long,
            dueDate: LocalDate?,
            status: DebtStatus,
            note: String?,
            version: Long,
            createdBy: FinanceActorRef?,
            createdAt: Instant,
            updatedAt: Instant,
            personalContact: Boolean,
        ) = Debt(
            id,
            accommodationId,
            code,
            kind,
            supplierId,
            bookingId,
            source,
            partyName,
            contact,
            total,
            settled,
            dueDate,
            status,
            note,
            version,
            createdBy,
            createdAt,
            updatedAt,
            personalContact,
        )
    }
}

class DebtSettlement private constructor(
    val id: String,
    val accommodationId: String,
    val debtId: String,
    val amount: Long,
    val method: PaymentMethod,
    val cashEntryId: String,
    val reference: String?,
    val note: String?,
    val idempotency: CashIdempotency,
    val createdBy: FinanceActorRef,
    val createdAt: Instant,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || debtId.isBlank() || cashEntryId.isBlank() || amount < 1) {
            invalid("Invalid debt settlement")
        }
    }

    companion object {
        fun record(
            id: String,
            debt: Debt,
            amount: Long,
            method: PaymentMethod,
            cashEntryId: String,
            reference: String?,
            note: String?,
            idempotency: CashIdempotency,
            actor: FinanceActorRef,
            now: Instant,
        ) = DebtSettlement(
            id,
            debt.accommodationId,
            debt.id,
            amount,
            method,
            cashEntryId,
            optionalText(reference, "reference", FinanceTextLimits.REFERENCE),
            optionalText(note, "note", FinanceTextLimits.NOTE),
            idempotency,
            actor,
            now,
        )

        fun rehydrate(
            id: String,
            accommodationId: String,
            debtId: String,
            amount: Long,
            method: PaymentMethod,
            cashEntryId: String,
            reference: String?,
            note: String?,
            idempotency: CashIdempotency,
            createdBy: FinanceActorRef,
            createdAt: Instant,
        ) = DebtSettlement(id, accommodationId, debtId, amount, method, cashEntryId, reference, note, idempotency, createdBy, createdAt)
    }
}
