package com.diid.stayflow.pricing.adapter.outbound.transaction

import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/**
 * REQUIRED propagation: booking calls join its own transaction, so a pricing failure there marks the whole
 * booking transaction rollback-only.
 */
class SpringPricingUnitOfWork(
    manager: PlatformTransactionManager,
) : PricingUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
