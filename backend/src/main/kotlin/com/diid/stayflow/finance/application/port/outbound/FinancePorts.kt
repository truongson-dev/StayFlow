package com.diid.stayflow.finance.application.port.outbound

import com.diid.stayflow.finance.application.command.FinanceActor
import com.diid.stayflow.finance.domain.model.CashShiftSettings
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtReminderStage
import com.diid.stayflow.finance.domain.model.FinanceAccommodation
import com.diid.stayflow.finance.domain.model.OnDutyCloser
import java.time.Instant
import java.time.ZoneId

/** Joins the caller's transaction, so system ports write atomically with billing or inventory. */
interface FinanceUnitOfWork {
    fun <T> execute(block: () -> T): T
}

fun interface FinanceIdentity {
    fun current(): FinanceActor
}

fun interface FinanceAuthorization {
    /** Permission and accommodation scope; throws FINANCE_UNAUTHENTICATED/FORBIDDEN/NOT_FOUND. */
    fun require(
        actor: FinanceActor,
        accommodationId: String,
        permission: String,
    )
}

fun interface FinanceAccommodations {
    fun read(accommodationId: String): FinanceAccommodation
}

fun interface FinancePolicies {
    fun cashShift(accommodationId: String): CashShiftSettings
}

fun interface FinanceTasks {
    /** Categories of the tasks that exist in the accommodation; unknown or foreign ids are absent. */
    fun categories(
        accommodationId: String,
        taskIds: Set<String>,
    ): Map<String, String>
}

fun interface FinanceCloserDirectory {
    /** Active staff on a live work shift at [now] who effectively hold the permission to close a cash shift. */
    fun onDuty(
        accommodationId: String,
        now: Instant,
    ): List<OnDutyCloser>
}

/** Transaction-scoped mutual exclusion per accommodation and key (shift opening, codes, idempotency keys). */
fun interface FinanceLocks {
    fun acquire(
        accommodationId: String,
        key: String,
    )
}

/** Who hears about a payable of an accommodation: its Owner and the active staff who may settle debts. */
data class DebtReminderAudience(
    val zone: ZoneId,
    val ownerId: String,
    val staffIds: Set<String>,
)

fun interface DebtReminderAudiences {
    /** Null when the accommodation is gone, so nobody is left to remind. */
    fun of(accommodationId: String): DebtReminderAudience?
}

fun interface DebtReminderNotices {
    /** Bells the audience once per [Debt.reminderEventId]; repeating it adds nothing. */
    fun notify(
        debt: Debt,
        stage: DebtReminderStage,
        audience: DebtReminderAudience,
        expiresAt: Instant,
    )
}
