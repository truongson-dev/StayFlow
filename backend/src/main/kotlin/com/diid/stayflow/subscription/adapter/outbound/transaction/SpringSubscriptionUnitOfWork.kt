package com.diid.stayflow.subscription.adapter.outbound.transaction

import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

class SpringSubscriptionUnitOfWork(
    manager: PlatformTransactionManager,
) : SubscriptionUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = transaction.execute { Result.success(block()) }!!.getOrThrow()
}
