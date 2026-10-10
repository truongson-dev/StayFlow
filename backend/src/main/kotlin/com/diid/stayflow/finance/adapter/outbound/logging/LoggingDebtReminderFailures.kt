package com.diid.stayflow.finance.adapter.outbound.logging

import com.diid.stayflow.finance.application.port.outbound.DebtReminderFailures
import org.slf4j.LoggerFactory

/** One WARN per payable whose reminder failed, with its code and the failure. */
class LoggingDebtReminderFailures : DebtReminderFailures {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(
        debtCode: String,
        failure: RuntimeException,
    ) {
        logger.warn("Payable reminder {} failed; retrying at the next tick", debtCode, failure)
    }
}
