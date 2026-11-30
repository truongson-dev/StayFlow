package com.diid.stayflow.finance.domain.model

import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.exception.invalid
import com.diid.stayflow.finance.domain.exception.invalidField
import java.time.Instant
import java.time.LocalDate

enum class CashShiftStatus {
    OPEN,
    CLOSED,
}

enum class CashCloseMethod {
    MANUAL,
    QUICK_SYSTEM,
}

/** Counted notes by denomination; the key set is the VND cash series in circulation. */
class CashDenominations private constructor(
    val counts: Map<Long, Int>,
) {
    val total: Long get() = counts.entries.sumOf { it.key * it.value }

    override fun equals(other: Any?) = other is CashDenominations && other.counts == counts

    override fun hashCode() = counts.hashCode()

    companion object {
        val ALLOWED: List<Long> = listOf(500_000, 200_000, 100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000, 500, 200)
        private const val MAX_COUNT = 1_000_000

        /** Keys are decimal VND strings as sent in JSON (`{"500000": 2}`). */
        fun of(raw: Map<String, Int>): CashDenominations {
            val counts =
                raw.entries.associate { (key, count) ->
                    val value = key.takeIf { it.matches(Regex("[1-9][0-9]{0,8}")) }?.toLong()
                    if (value == null || value !in ALLOWED) {
                        invalid("Unknown denomination", "FINANCE_INVALID_DENOMINATION", mapOf("denomination" to key))
                    }
                    if (count !in 0..MAX_COUNT) invalidField("countedDenominations", "Note counts must be between 0 and $MAX_COUNT")
                    value to count
                }
            return CashDenominations(counts.toSortedMap(compareByDescending { it }))
        }
    }
}

/** CASH IN/OUT totals of one shift (voided entries and reversal lines cancel out) and its count of entries of any method. */
data class CashTally(
    val cashIn: Long,
    val cashOut: Long,
    val entryCount: Int,
) {
    companion object {
        val EMPTY = CashTally(0, 0, 0)
    }
}

class CashShift private constructor(
    val id: String,
    val accommodationId: String,
    val businessDate: LocalDate,
    val sequence: Int,
    val modeAtOpen: CashShiftMode,
    val status: CashShiftStatus,
    val openingCash: Long,
    val expectedCash: Long?,
    val countedCash: Long?,
    val variance: Long?,
    val countedDenominations: CashDenominations?,
    val closeMethod: CashCloseMethod?,
    val openNote: String?,
    val handoverNote: String?,
    val openedBy: FinanceActorRef,
    val closedBy: FinanceActorRef?,
    val openedAt: Instant,
    val closedAt: Instant?,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        val closed = status == CashShiftStatus.CLOSED
        if (id.isBlank() || accommodationId.isBlank() || sequence < 1 || openingCash < 0 || modeAtOpen == CashShiftMode.OFF) {
            invalid("Invalid cash shift")
        }
        val closeFacts = listOf(expectedCash, countedCash, variance, closeMethod, closedBy, closedAt)
        if (closeFacts.any { (it != null) != closed }) invalid("Cash shift close facts conflict with its status")
        if (closed &&
            variance != FinanceAmounts.difference(countedCash!!, expectedCash!!, "variance")
        ) {
            invalid("Cash variance must equal counted minus expected")
        }
        if (countedDenominations != null && closeMethod != CashCloseMethod.MANUAL) invalid("Only a manual close counts notes")
    }

    /**
     * A shift still open once the cash day of its business date has closed ([cashDate] is later, see
     * [CashShiftSettings.cashDate]) blocks new cash until it is closed.
     */
    fun overdue(cashDate: LocalDate) = status == CashShiftStatus.OPEN && businessDate < cashDate

    /** `opening + Σ CASH IN − Σ CASH OUT` over every entry of the shift. */
    fun expected(tally: CashTally): Long = FinanceAmounts.balance(openingCash, tally.cashIn, tally.cashOut)

    /**
     * A new cash payout comes out of this shift's drawer, so it may not take more than the drawer holds now
     * (`FINANCE_SHIFT_CASH_INSUFFICIENT` with the cash [expected] there as `available`).
     */
    fun requireCashFor(
        amount: Long,
        tally: CashTally,
    ) {
        val available = expected(tally)
        if (amount > available) {
            conflict(
                "The cash drawer holds less than this payout",
                "FINANCE_SHIFT_CASH_INSUFFICIENT",
                mapOf("available" to available.coerceAtLeast(0)),
            )
        }
    }

    fun close(
        method: CashCloseMethod,
        denominations: CashDenominations?,
        note: String?,
        tally: CashTally,
        actor: FinanceActorRef,
        now: Instant,
    ): CashShift {
        if (status != CashShiftStatus.OPEN) conflict("Cash shift is not open", "FINANCE_SHIFT_NOT_OPEN")
        val handover = modeAtOpen == CashShiftMode.HANDOVER
        if (handover && method != CashCloseMethod.MANUAL) {
            conflict("A handover shift must be closed by counting cash", "FINANCE_HANDOVER_MANUAL_CLOSE_REQUIRED")
        }
        val text = optionalText(note, "handoverNote", FinanceTextLimits.NOTE)
        val expected = expected(tally)
        val counted =
            when (method) {
                CashCloseMethod.MANUAL -> {
                    (denominations ?: invalidField("countedDenominations", "Counted notes are required")).total
                }

                CashCloseMethod.QUICK_SYSTEM -> {
                    if (denominations != null) invalidField("countedDenominations", "A quick close does not count notes")
                    if (expected < 0) {
                        conflict(
                            "The ledger cash is negative; count the actual cash and close manually with a variance note",
                            "FINANCE_NEGATIVE_CASH_REQUIRES_COUNT",
                            mapOf("expectedCash" to expected),
                        )
                    }
                    expected
                }
            }
        if (handover && text == null) invalidField("handoverNote", "A handover shift requires a handover note")
        if (counted != expected && text == null) conflict("A cash variance requires a note", "FINANCE_VARIANCE_NOTE_REQUIRED")
        return CashShift(
            id,
            accommodationId,
            businessDate,
            sequence,
            modeAtOpen,
            CashShiftStatus.CLOSED,
            openingCash,
            expected,
            counted,
            FinanceAmounts.difference(counted, expected, "variance"),
            denominations,
            method,
            openNote,
            text,
            openedBy,
            actor,
            openedAt,
            now,
            createdAt,
            maxOf(now, updatedAt),
        )
    }

    companion object {
        fun open(
            id: String,
            accommodationId: String,
            mode: CashShiftMode,
            businessDate: LocalDate,
            sequence: Int,
            openingCash: Long,
            note: String?,
            actor: FinanceActorRef,
            now: Instant,
        ): CashShift {
            if (openingCash < 0) invalidField("openingCash", "Opening cash must not be negative")
            return CashShift(
                id,
                accommodationId,
                businessDate,
                sequence,
                mode,
                CashShiftStatus.OPEN,
                openingCash,
                null,
                null,
                null,
                null,
                null,
                optionalText(note, "note", FinanceTextLimits.NOTE),
                null,
                actor,
                null,
                now,
                null,
                now,
                now,
            )
        }

        fun rehydrate(
            id: String,
            accommodationId: String,
            businessDate: LocalDate,
            sequence: Int,
            modeAtOpen: CashShiftMode,
            status: CashShiftStatus,
            openingCash: Long,
            expectedCash: Long?,
            countedCash: Long?,
            variance: Long?,
            countedDenominations: CashDenominations?,
            closeMethod: CashCloseMethod?,
            openNote: String?,
            handoverNote: String?,
            openedBy: FinanceActorRef,
            closedBy: FinanceActorRef?,
            openedAt: Instant,
            closedAt: Instant?,
            createdAt: Instant,
            updatedAt: Instant,
        ) = CashShift(
            id,
            accommodationId,
            businessDate,
            sequence,
            modeAtOpen,
            status,
            openingCash,
            expectedCash,
            countedCash,
            variance,
            countedDenominations,
            closeMethod,
            openNote,
            handoverNote,
            openedBy,
            closedBy,
            openedAt,
            closedAt,
            createdAt,
            updatedAt,
        )
    }
}
