package com.diid.stayflow.finance.domain.model

import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.exception.invalid
import com.diid.stayflow.finance.domain.exception.invalidField
import java.time.Instant
import java.time.LocalDate

enum class CashDirection {
    IN,
    OUT,
    ;

    fun reversed() = if (this == IN) OUT else IN
}

/**
 * [manualDirection] is the only direction a manual line of the group takes; `null` marks a group another flow owns
 * (decision F1): billing's payments and refunds, inventory's service orders and the AP settlement to a supplier.
 */
enum class CashGroup(
    val manualDirection: CashDirection?,
) {
    ROOM_PAYMENT(null),
    SERVICE(null),
    DEPOSIT(null),
    REFUND(null),
    UTILITY(CashDirection.OUT),
    SALARY(CashDirection.OUT),
    SUPPLIER(null),
    OTHER_IN(CashDirection.IN),
    OTHER_OUT(CashDirection.OUT),
    ;

    /** A manual line keeps the cash book matching its source flows: no owned group, no reversed direction. */
    fun requireManual(direction: CashDirection) {
        val allowed =
            manualDirection
                ?: invalid("$name lines are recorded by their own flow", "FINANCE_GROUP_OWNED", mapOf("field" to "group"))
        if (direction != allowed) {
            invalid(
                "$name lines are $allowed lines",
                "FINANCE_GROUP_DIRECTION_MISMATCH",
                mapOf("field" to "direction", "expected" to allowed.name),
            )
        }
    }
}

enum class CashEntryStatus {
    POSTED,
    VOID,
}

/**
 * [owned] entries mirror a document of another workflow (payment, debt settlement, walk-in service order, stock receipt):
 * only that owner may reverse them, so the document and the cash book never disagree.
 */
enum class CashRefType(
    val owned: Boolean,
) {
    PAYMENT(true),
    DEBT_SETTLEMENT(true),
    SERVICE_ORDER(true),
    INVENTORY_DOCUMENT(true),
    TASK(false),
    CASH_ENTRY_VOID(false),
}

data class CashEntryRef(
    val type: CashRefType,
    val id: String,
) {
    init {
        if (id.isBlank()) invalidField("refId", "Reference id is required")
    }
}

/** Client retry key of a money write; the fingerprint binds the key to one request body. */
data class CashIdempotency(
    val key: String,
    val fingerprint: String,
) {
    init {
        if (key.isBlank() || key.length > MAX_KEY) invalidField("Idempotency-Key", "Idempotency-Key must be 1-$MAX_KEY characters")
        if (fingerprint.isBlank()) invalid("Missing request fingerprint")
    }

    /** Same key: the same body replays the stored result, another body is a conflict. */
    fun requireSameRequest(other: CashIdempotency) {
        if (other.fingerprint != fingerprint) {
            conflict("Idempotency-Key was already used for a different request", "FINANCE_IDEMPOTENCY_CONFLICT")
        }
    }

    companion object {
        const val MAX_KEY = 200
    }
}

/** Append-only cash book line. Voiding marks the original and appends an opposite reversal line. */
class CashEntry private constructor(
    val id: String,
    val accommodationId: String,
    val shiftId: String?,
    val businessDate: LocalDate,
    val direction: CashDirection,
    val group: CashGroup,
    val amount: Long,
    val method: PaymentMethod,
    val ref: CashEntryRef?,
    val note: String?,
    val status: CashEntryStatus,
    val voidReason: String?,
    val voidedAt: Instant?,
    val voidedBy: FinanceActorRef?,
    val voidOfId: String?,
    val idempotency: CashIdempotency?,
    val createdBy: FinanceActorRef?,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || amount < 1) invalid("Invalid cash entry")
        if ((voidOfId != null) != (ref?.type == CashRefType.CASH_ENTRY_VOID) || (voidOfId != null && ref?.id != voidOfId)) {
            invalid("A reversal line references exactly the entry it reverses")
        }
        if ((status == CashEntryStatus.VOID) != (voidReason != null && voidedAt != null)) invalid("Void facts conflict with status")
    }

    val reversal get() = voidOfId != null
    val owned get() = ref?.type?.owned == true

    /**
     * Returns the voided original and its reversal: opposite direction, same group, amount and method,
     * dated today and attached to the shift the gate resolves now.
     */
    fun void(
        reason: String?,
        byOwner: Boolean,
        reversalId: String,
        reversalShiftId: String?,
        today: LocalDate,
        actor: FinanceActorRef,
        now: Instant,
    ): Pair<CashEntry, CashEntry> {
        requireVoidable(byOwner)
        val text = voidReason(reason)
        val voided =
            CashEntry(
                id,
                accommodationId,
                shiftId,
                businessDate,
                direction,
                group,
                amount,
                method,
                ref,
                note,
                CashEntryStatus.VOID,
                text,
                now,
                actor,
                voidOfId,
                idempotency,
                createdBy,
                createdAt,
                maxOf(now, updatedAt),
            )
        val line =
            CashEntry(
                reversalId,
                accommodationId,
                reversalShiftId,
                today,
                direction.reversed(),
                group,
                amount,
                method,
                CashEntryRef(CashRefType.CASH_ENTRY_VOID, id),
                text,
                CashEntryStatus.POSTED,
                null,
                null,
                null,
                id,
                null,
                actor,
                now,
                now,
            )
        return voided to line
    }

    /** Attaches an unstored line to its shift and the open accounting date resolved by the cash book. */
    fun inShift(
        shiftId: String?,
        businessDate: LocalDate = this.businessDate,
    ) = CashEntry(
        id,
        accommodationId,
        shiftId,
        businessDate,
        direction,
        group,
        amount,
        method,
        ref,
        note,
        status,
        voidReason,
        voidedAt,
        voidedBy,
        voidOfId,
        idempotency,
        createdBy,
        createdAt,
        updatedAt,
    )

    /** Checked before the shift gate so a rejected void never reports a shift failure. */
    fun requireVoidable(byOwner: Boolean) {
        if (status == CashEntryStatus.VOID ||
            reversal
        ) {
            conflict("Cash entry is already void or is a reversal", "FINANCE_ENTRY_ALREADY_VOID")
        }
        if (owned && !byOwner) conflict("Cash entry is owned by another document", "FINANCE_ENTRY_OWNED")
    }

    companion object {
        /** Validated before the shift gate so a bad reason is reported as input, not as a shift failure. */
        fun voidReason(raw: String?): String = requiredText(raw, "reason", FinanceTextLimits.REASON)

        fun record(
            id: String,
            accommodationId: String,
            shiftId: String?,
            businessDate: LocalDate,
            direction: CashDirection,
            group: CashGroup,
            amount: Long,
            method: PaymentMethod,
            ref: CashEntryRef?,
            note: String?,
            idempotency: CashIdempotency?,
            actor: FinanceActorRef?,
            now: Instant,
        ): CashEntry {
            if (amount < 1) invalidField("amount", "Amount must be at least 1")
            if (ref?.type == CashRefType.CASH_ENTRY_VOID) invalidField("refType", "Reversal lines are created by voiding")
            return CashEntry(
                id,
                accommodationId,
                shiftId,
                businessDate,
                direction,
                group,
                amount,
                method,
                ref,
                optionalText(note, "note", FinanceTextLimits.NOTE),
                CashEntryStatus.POSTED,
                null,
                null,
                null,
                null,
                idempotency,
                actor,
                now,
                now,
            )
        }

        fun rehydrate(
            id: String,
            accommodationId: String,
            shiftId: String?,
            businessDate: LocalDate,
            direction: CashDirection,
            group: CashGroup,
            amount: Long,
            method: PaymentMethod,
            ref: CashEntryRef?,
            note: String?,
            status: CashEntryStatus,
            voidReason: String?,
            voidedAt: Instant?,
            voidedBy: FinanceActorRef?,
            voidOfId: String?,
            idempotency: CashIdempotency?,
            createdBy: FinanceActorRef?,
            createdAt: Instant,
            updatedAt: Instant,
        ) = CashEntry(
            id,
            accommodationId,
            shiftId,
            businessDate,
            direction,
            group,
            amount,
            method,
            ref,
            note,
            status,
            voidReason,
            voidedAt,
            voidedBy,
            voidOfId,
            idempotency,
            createdBy,
            createdAt,
            updatedAt,
        )
    }
}
