package com.diid.stayflow.communication.adapter.outbound.transaction

import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import org.springframework.transaction.support.TransactionTemplate

class SpringCommunicationUnitOfWork(
    manager: PlatformTransactionManager,
) : CommunicationUnitOfWork {
    private val transactions = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T {
        var result: T? = null
        transactions.executeWithoutResult { result = block() }
        @Suppress("UNCHECKED_CAST")
        return result as T
    }

    override fun afterRollback(action: () -> Unit) {
        check(TransactionSynchronizationManager.isActualTransactionActive())
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                override fun afterCompletion(status: Int) {
                    if (status == TransactionSynchronization.STATUS_ROLLED_BACK) action()
                }
            },
        )
    }
}
