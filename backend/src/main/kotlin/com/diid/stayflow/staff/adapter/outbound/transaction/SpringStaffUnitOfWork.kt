package com.diid.stayflow.staff.adapter.outbound.transaction

import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

class SpringStaffUnitOfWork(
    manager: PlatformTransactionManager,
) : StaffUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
