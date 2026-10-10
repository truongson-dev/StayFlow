package com.diid.stayflow.einvoice.adapter.outbound.transaction

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate

/** REQUIRED for use cases; REQUIRES_NEW for the checkout draft, which must never touch the checkout's transaction. */
class SpringEinvoiceUnitOfWork(
    manager: PlatformTransactionManager,
) : EinvoiceUnitOfWork {
    private val transaction = TransactionTemplate(manager)
    private val separate = TransactionTemplate(manager).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW }

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    override fun <T> executeNew(block: () -> T): T = requireNotNull(separate.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
