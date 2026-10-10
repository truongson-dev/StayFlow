package com.diid.stayflow.property.adapter.outbound.transaction
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

class SpringPropertyUnitOfWork(
    manager: PlatformTransactionManager,
) : PropertyUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
