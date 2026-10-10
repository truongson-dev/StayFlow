package com.diid.stayflow.authorization.adapter.outbound.transaction

import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

class SpringAuthorizationUnitOfWork(
    manager: PlatformTransactionManager,
) : AuthorizationUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = transaction.execute { Holder(block()) }!!.value

    private data class Holder<T>(
        val value: T,
    )
}
