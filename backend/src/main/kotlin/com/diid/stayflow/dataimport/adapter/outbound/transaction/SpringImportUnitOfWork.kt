package com.diid.stayflow.dataimport.adapter.outbound.transaction

import com.diid.stayflow.dataimport.application.port.outbound.ImportUnitOfWork
import com.diid.stayflow.dataimport.application.port.outbound.RowIsolation
import jakarta.persistence.EntityManager
import org.hibernate.Session
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/**
 * One transaction around the whole import, bounded in time. Each row runs behind a JDBC savepoint on that transaction's
 * connection, so a refused row undoes only itself and the reason can be reported while the rows around it are still
 * judged. Spring's nested propagation is not used: Hibernate's JPA dialect cannot hand it a savepoint.
 */
class SpringImportUnitOfWork(
    manager: PlatformTransactionManager,
    private val entityManager: EntityManager,
) : ImportUnitOfWork {
    private val outer = TransactionTemplate(manager).apply { timeout = TIMEOUT_SECONDS }

    override fun <T> dryRun(block: (RowIsolation) -> T): T =
        requireNotNull(
            outer.execute { status ->
                val result = block(isolation())
                status.setRollbackOnly()
                Box(result)
            },
        ).value

    override fun <T> commitIf(
        keep: (T) -> Boolean,
        block: (RowIsolation) -> T,
    ): T =
        requireNotNull(
            outer.execute { status ->
                val result = block(isolation())
                if (!keep(result)) status.setRollbackOnly()
                Box(result)
            },
        ).value

    private fun isolation() =
        object : RowIsolation {
            override fun <T> attempt(block: () -> T): T {
                // What an earlier row left unsaved must reach the database first, or a failure here would be blamed on it.
                entityManager.flush()
                val session = entityManager.unwrap(Session::class.java)
                val savepoint = session.doReturningWork { connection -> connection.setSavepoint() }
                try {
                    return block().also {
                        entityManager.flush()
                        session.doWork { connection -> connection.releaseSavepoint(savepoint) }
                    }
                } catch (failure: Exception) {
                    // Back to the savepoint; entities the failed row touched no longer match the database.
                    session.doWork { connection -> connection.rollback(savepoint) }
                    entityManager.clear()
                    throw failure
                }
            }
        }

    private data class Box<T>(
        val value: T,
    )

    private companion object {
        const val TIMEOUT_SECONDS = 60
    }
}
