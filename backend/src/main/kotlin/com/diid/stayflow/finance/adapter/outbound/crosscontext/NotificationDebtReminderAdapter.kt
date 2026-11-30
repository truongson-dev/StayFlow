package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.port.outbound.DebtReminderAudience
import com.diid.stayflow.finance.application.port.outbound.DebtReminderNotices
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtReminderStage
import com.diid.stayflow.notification.application.command.EnqueueDebtDueNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueDebtDueNotificationUseCase
import java.text.NumberFormat
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The stored title and body are the Vietnamese fallback like every notification kind; push and the apps localize from params. */
class NotificationDebtReminderAdapter(
    private val enqueue: EnqueueDebtDueNotificationUseCase,
) : DebtReminderNotices {
    override fun notify(
        debt: Debt,
        stage: DebtReminderStage,
        audience: DebtReminderAudience,
        expiresAt: Instant,
    ) = financeContext {
        val dueDate = requireNotNull(debt.dueDate) { "A reminded payable has a due date" }
        enqueue.execute(
            EnqueueDebtDueNotificationCommand(
                debt.accommodationId,
                debt.reminderEventId(stage),
                audience.ownerId,
                audience.staffIds,
                if (stage == DebtReminderStage.OVERDUE) "Công nợ đã quá hạn trả" else "Công nợ sắp đến hạn trả",
                "${debt.partyName}: ${NumberFormat.getIntegerInstance(VIETNAMESE).format(debt.remaining)} đ, " +
                    "hạn trả ${DUE_DATE.format(dueDate)}",
                expiresAt,
                mapOf(
                    "stage" to stage.name,
                    "debtId" to debt.id,
                    "debtCode" to debt.code,
                    "partyName" to debt.partyName,
                    "remaining" to debt.remaining,
                    "dueDate" to dueDate.toString(),
                ),
            ),
        )
    }

    private companion object {
        val VIETNAMESE: Locale = Locale.forLanguageTag("vi")
        val DUE_DATE: DateTimeFormatter = DateTimeFormatter.ofPattern("dd/MM/yyyy")
    }
}
