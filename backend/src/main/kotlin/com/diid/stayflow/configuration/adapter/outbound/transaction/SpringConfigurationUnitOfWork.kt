package com.diid.stayflow.configuration.adapter.outbound.transaction
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

class SpringConfigurationUnitOfWork(
    manager: PlatformTransactionManager,
) : ConfigurationUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = requireNotNull(transaction.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
