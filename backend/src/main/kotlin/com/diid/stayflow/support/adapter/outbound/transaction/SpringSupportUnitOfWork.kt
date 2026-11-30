package com.diid.stayflow.support.adapter.outbound.transaction

import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import org.springframework.transaction.support.TransactionTemplate

class SpringSupportUnitOfWork(
    manager: PlatformTransactionManager,
) : SupportUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = transaction.execute { Result.success(block()) }!!.getOrThrow()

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
