package com.diid.stayflow.finance.adapter.inbound.scheduling

import com.diid.stayflow.finance.application.port.inbound.RemindDueDebtsUseCase
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/** Announces supplier payables the day before they fall due and once they are overdue. */
@Component
@ConditionalOnProperty(name = ["finance.debt-reminder.enabled"], havingValue = "true", matchIfMissing = true)
class DebtDueReminderScheduler(
    private val remind: RemindDueDebtsUseCase,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    @Scheduled(
        fixedDelayString = "\${finance.debt-reminder.delay-ms:300000}",
        initialDelayString = "\${finance.debt-reminder.delay-ms:300000}",
    )
    fun remind() {
        try {
            remind.execute()
        } catch (failure: RuntimeException) {
            logger.warn("Payable reminder batch failed; retrying at the next tick", failure)
        }
    }
}
