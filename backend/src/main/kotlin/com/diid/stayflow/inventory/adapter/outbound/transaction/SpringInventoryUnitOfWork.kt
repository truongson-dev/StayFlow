package com.diid.stayflow.inventory.adapter.outbound.transaction

import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/**
 * REQUIRED propagation: billing and finance join this transaction, so a stock change and its folio line, cash line
 * or payable commit together; a failure there marks the whole transaction rollback-only.
 */
class SpringInventoryUnitOfWork(
    manager: PlatformTransactionManager,
) : InventoryUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
