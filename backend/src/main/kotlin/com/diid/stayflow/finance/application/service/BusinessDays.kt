package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.outbound.BusinessDayIssue
import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.application.port.outbound.FinancePolicies
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationFailureKind
import com.diid.stayflow.finance.domain.model.BusinessDay
import com.diid.stayflow.finance.domain.port.outbound.BusinessDayRepository
import com.diid.stayflow.finance.domain.service.BusinessDayClosingPolicy
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** The caller joins a Finance transaction; postings and closing must acquire this same guard. */
class BusinessDays(
    private val days: BusinessDayRepository,
    private val locks: FinanceLocks,
    private val policies: FinancePolicies,
    private val policy: BusinessDayClosingPolicy,
    private val clock: Clock,
) {
    /** Read-only preview before the first financial posting initializes tracking. */
    fun date(scope: FinanceScope): LocalDate =
        days.current(scope.id)?.date
            ?: policies.cashShift(scope.id).cashDate(scope.accommodation, scope.now)

    fun latestClosableDate(scope: FinanceScope): LocalDate =
        policies.cashShift(scope.id).cashDate(scope.accommodation, scope.now).minusDays(1)

    /** When [date] can first be closed, in the hotel's zone and by its configured closing time. */
    fun closableFrom(
        scope: FinanceScope,
        date: LocalDate,
    ): Instant = policies.cashShift(scope.id).closableFrom(date, scope.accommodation)

    fun current(scope: FinanceScope): BusinessDay {
        locks.acquire(scope.id, LOCK)
        return initialize(scopeAtLock(scope))
    }

    private fun initialize(scope: FinanceScope): BusinessDay =
        days.current(scope.id) ?: BusinessDay(
            UUID.randomUUID().toString(),
            scope.id,
            policies.cashShift(scope.id).cashDate(scope.accommodation, scope.now),
            scope.now,
        ).also(days::insert)

    /** Reads under the guard. A replay returns its original close, never the next day's newly opened state. */
    fun close(
        scope: FinanceScope,
        expectedDate: LocalDate,
        note: String?,
        checklist: () -> BusinessDayBlockers,
    ): BusinessDay {
        locks.acquire(scope.id, LOCK)
        days.find(scope.id, expectedDate)?.takeIf { it.closedAt != null }?.let { return it }
        val lockedScope = scopeAtLock(scope)
        val current = initialize(lockedScope)
        val latest = latestClosableDate(lockedScope)
        val checks = checklist()
        val nextDate =
            policy.nextDate(
                current.date,
                expectedDate,
                latest,
                checks.departures,
                checks.arrivals,
                checks.cashShift,
                checks.roomOccupancy,
            )
        val closedAt = clock.instant()
        val closed = current.close(scope.author(), closedAt, note)
        days.close(closed)
        days.insert(BusinessDay(UUID.randomUUID().toString(), scope.id, nextDate, closedAt))
        return closed
    }

    // A scope is captured before waiting for the database guard; its time may precede the winning transaction.
    private fun scopeAtLock(scope: FinanceScope) = FinanceScope(scope.accommodation, scope.actor, clock.instant())

    companion object {
        const val LOCK = "finance:business-day"
    }
}

/** Fresh domain projections supplied by the closing application service, never client-supplied flags. */
data class BusinessDayBlockers(
    val departures: Boolean,
    val arrivals: Boolean,
    val cashShift: Boolean,
    val roomOccupancy: Boolean,
) {
    companion object {
        fun from(issues: List<BusinessDayIssue>): BusinessDayBlockers {
            if (issues.any { it.kind !in setOf("departures", "arrivals", "cashShift", "roomOccupancy") }) {
                throw FinanceOperationException(
                    "FINANCE_UNAVAILABLE",
                    FinanceOperationFailureKind.UNAVAILABLE,
                    "Closing checklist contains unsupported facts",
                )
            }
            return BusinessDayBlockers(
                issues.any { it.kind == "departures" },
                issues.any { it.kind == "arrivals" },
                issues.any { it.kind == "cashShift" },
                issues.any { it.kind == "roomOccupancy" },
            )
        }
    }
}
