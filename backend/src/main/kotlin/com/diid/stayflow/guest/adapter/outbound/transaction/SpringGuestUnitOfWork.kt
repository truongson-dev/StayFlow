package com.diid.stayflow.guest.adapter.outbound.transaction

import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate

/** REQUIRED propagation: public ports join the caller's transaction, web calls start their own. */
class SpringGuestUnitOfWork(
    manager: PlatformTransactionManager,
) : GuestUnitOfWork {
    private val transaction = TransactionTemplate(manager)
    private val independent = TransactionTemplate(manager).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW }

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    override fun <T> executeNew(block: () -> T): T = requireNotNull(independent.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
