package com.diid.stayflow.billing.adapter.outbound.transaction

import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/**
 * REQUIRED propagation: booking and inventory calls join their own transaction, so a billing failure there marks
 * the whole caller transaction rollback-only; HTTP calls start their own.
 */
class SpringBillingUnitOfWork(
    manager: PlatformTransactionManager,
) : BillingUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
