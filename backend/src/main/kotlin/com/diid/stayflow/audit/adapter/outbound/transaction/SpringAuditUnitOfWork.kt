package com.diid.stayflow.audit.adapter.outbound.transaction

import com.diid.stayflow.audit.application.port.outbound.AuditUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate

class SpringAuditUnitOfWork(
    manager: PlatformTransactionManager,
) : AuditUnitOfWork {
    private val writer = TransactionTemplate(manager).apply { propagationBehavior = TransactionDefinition.PROPAGATION_MANDATORY }
    private val reader = TransactionTemplate(manager).apply { isReadOnly = true }

    override fun <T> mandatory(block: () -> T): T = requireNotNull(writer.execute { Box(block()) }).value

    override fun <T> read(block: () -> T): T = requireNotNull(reader.execute { Box(block()) }).value

    private data class Box<T>(
        val value: T,
    )
}
