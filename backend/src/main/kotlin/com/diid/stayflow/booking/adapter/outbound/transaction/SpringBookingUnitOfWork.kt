package com.diid.stayflow.booking.adapter.outbound.transaction

import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/**
 * REQUIRED propagation: a booking write and the guest, pricing and billing steps it calls commit or roll back
 * together; system reads join their caller's transaction.
 */
class SpringBookingUnitOfWork(
    manager: PlatformTransactionManager,
) : BookingUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
