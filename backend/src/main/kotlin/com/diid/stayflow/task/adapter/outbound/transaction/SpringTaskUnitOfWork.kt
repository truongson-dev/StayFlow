package com.diid.stayflow.task.adapter.outbound.transaction

import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import org.springframework.transaction.support.TransactionTemplate

class SpringTaskUnitOfWork(
    manager: PlatformTransactionManager,
) : TaskUnitOfWork {
    private val transactions = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T {
        var result: T? = null
        transactions.executeWithoutResult { result = block() }
        @Suppress("UNCHECKED_CAST")
        return result as T
    }

    override fun afterCommit(block: () -> Unit) {
        check(TransactionSynchronizationManager.isSynchronizationActive())
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                override fun afterCommit() = block()
            },
        )
    }

    override fun afterRollback(block: () -> Unit) {
        check(TransactionSynchronizationManager.isSynchronizationActive())
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                override fun afterCompletion(status: Int) {
                    if (status == TransactionSynchronization.STATUS_ROLLED_BACK) block()
                }
            },
        )
    }
}
