package com.diid.stayflow.analytic.adapter.outbound.transaction

import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

class SpringAnalyticUnitOfWork(
    manager: PlatformTransactionManager,
) : AnalyticUnitOfWork {
    private val transactions = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T {
        var result: T? = null
        transactions.executeWithoutResult { result = block() }
        @Suppress("UNCHECKED_CAST")
        return result as T
    }
}
