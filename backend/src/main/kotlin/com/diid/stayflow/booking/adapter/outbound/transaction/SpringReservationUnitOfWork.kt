package com.diid.stayflow.booking.adapter.outbound.transaction

import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate

class SpringReservationUnitOfWork(
    manager: PlatformTransactionManager,
) : ReservationUnitOfWork {
    private val transactions = TransactionTemplate(manager)
    private val registration = TransactionTemplate(manager).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW }

    override fun <T> execute(block: () -> T): T = run(transactions, block)

    override fun <T> registrationAttempt(block: () -> T): T = run(registration, block)

    private fun <T> run(
        template: TransactionTemplate,
        block: () -> T,
    ): T {
        var result: T? = null
        template.executeWithoutResult { result = block() }
        @Suppress("UNCHECKED_CAST")
        return result as T
    }
}
