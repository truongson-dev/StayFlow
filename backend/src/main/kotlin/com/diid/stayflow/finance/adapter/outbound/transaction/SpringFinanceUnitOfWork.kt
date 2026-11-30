package com.diid.stayflow.finance.adapter.outbound.transaction

import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/** REQUIRED propagation: system ports join the caller's transaction, HTTP calls start their own. */
class SpringFinanceUnitOfWork(
    manager: PlatformTransactionManager,
) : FinanceUnitOfWork {
    private val transactions = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T {
        var result: T? = null
        transactions.executeWithoutResult { result = block() }
        @Suppress("UNCHECKED_CAST")
        return result as T
    }
}
