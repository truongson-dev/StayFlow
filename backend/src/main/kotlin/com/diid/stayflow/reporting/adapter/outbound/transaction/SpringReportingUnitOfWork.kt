package com.diid.stayflow.reporting.adapter.outbound.transaction

import com.diid.stayflow.reporting.application.port.outbound.ReportingUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/** REQUIRED and read-only: every facts port joins this one transaction and nothing is written. */
class SpringReportingUnitOfWork(
    manager: PlatformTransactionManager,
) : ReportingUnitOfWork {
    private val transaction = TransactionTemplate(manager).apply { isReadOnly = true }

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
