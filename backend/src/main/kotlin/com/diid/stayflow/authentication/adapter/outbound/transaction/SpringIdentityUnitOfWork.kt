package com.diid.stayflow.authentication.adapter.outbound.transaction

import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/**
 * Runs plain Kotlin application work in a Spring transaction; exceptions leaving the block cause rollback.
 * AuthenticationTransaction handles deliberate rejection updates inside the block so they can commit before an error is returned.
 */
class SpringIdentityUnitOfWork(
    manager: PlatformTransactionManager,
) : IdentityUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
