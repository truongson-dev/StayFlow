package com.diid.stayflow.finance.application.port.outbound

fun interface DebtReminderFailures {
    /** Reports a payable whose reminder failed and is retried at the next tick; the code only, never the party. */
    fun report(
        debtCode: String,
        failure: RuntimeException,
    )
}
