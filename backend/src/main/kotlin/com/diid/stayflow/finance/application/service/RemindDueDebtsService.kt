package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.RemindDueDebtsUseCase
import com.diid.stayflow.finance.application.port.outbound.DebtReminderAudience
import com.diid.stayflow.finance.application.port.outbound.DebtReminderAudiences
import com.diid.stayflow.finance.application.port.outbound.DebtReminderFailures
import com.diid.stayflow.finance.application.port.outbound.DebtReminderNotices
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtReminderStage
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.port.outbound.ReminderCursor
import java.time.Clock
import java.time.Duration
import java.time.LocalDate
import java.time.ZoneOffset

/**
 * Each payable is claimed and announced in its own transaction: the claim marks the stage announced for its due date, so
 * a restart, a later tick or a second node never repeats it, a failure leaves the claim undone for the next tick, and
 * a moved due date is announced again. The scan walks the candidates page by page, so a page of payables with nothing
 * to announce yet never hides the ones behind it.
 */
class RemindDueDebtsService(
    private val work: FinanceUnitOfWork,
    private val debts: DebtRepository,
    private val audiences: DebtReminderAudiences,
    private val notices: DebtReminderNotices,
    private val failures: DebtReminderFailures,
    private val clock: Clock,
    private val batchSize: Int = 100,
) : RemindDueDebtsUseCase {
    override fun execute(): Int {
        val utcToday = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)
        // An accommodation's date is at most a day ahead of UTC: due-soon starts the day before the due date, overdue after it.
        val dueSoonBy = utcToday.plusDays(2)
        val overdueBy = utcToday
        val audience = mutableMapOf<String, DebtReminderAudience?>()
        var reminded = 0
        var cursor: ReminderCursor? = null
        do {
            val page = work.execute { debts.payablesToRemind(dueSoonBy, overdueBy, cursor, batchSize) }
            reminded +=
                page.count { debt ->
                    try {
                        work.execute { remind(debt, audience) }
                    } catch (failure: RuntimeException) {
                        failures.report(debt.code, failure)
                        false
                    }
                }
            cursor = page.lastOrNull()?.let { last -> last.dueDate?.let { ReminderCursor(it, last.id) } }
        } while (page.size == batchSize)
        return reminded
    }

    private fun remind(
        debt: Debt,
        known: MutableMap<String, DebtReminderAudience?>,
    ): Boolean {
        val dueDate = debt.dueDate ?: return false
        if (!known.containsKey(debt.accommodationId)) known[debt.accommodationId] = audiences.of(debt.accommodationId)
        val audience = known[debt.accommodationId]
        if (audience == null) {
            // Nobody is left to hear it: close the payable's reminders so it is never scanned again.
            debts.claimReminder(debt.id, DebtReminderStage.OVERDUE, dueDate)
            return false
        }
        val now = clock.instant()
        val stage = debt.reminderStage(LocalDate.ofInstant(now, audience.zone)) ?: return false
        if (!debts.claimReminder(debt.id, stage, dueDate)) return false
        notices.notify(debt, stage, audience, now.plus(PUSH_TTL))
        return true
    }

    private companion object {
        /** A reminder is stale a day later: the next stage or the payment has replaced it. */
        val PUSH_TTL: Duration = Duration.ofDays(1)
    }
}
