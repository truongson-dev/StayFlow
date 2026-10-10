package com.diid.stayflow.finance.adapter.outbound.transaction

import com.diid.stayflow.finance.application.port.outbound.BusinessDayIssue
import com.diid.stayflow.finance.application.port.outbound.FinanceBusinessDayChecks
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationFailureKind
import org.springframework.dao.DataAccessException
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.TransactionException
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant

/** One committed operational snapshot, started after the caller acquires its accounting-day guard. */
class SnapshotBusinessDayChecks(
    private val delegate: FinanceBusinessDayChecks,
    manager: PlatformTransactionManager,
) : FinanceBusinessDayChecks {
    private val snapshots =
        TransactionTemplate(manager).apply {
            propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW
            isolationLevel = TransactionDefinition.ISOLATION_REPEATABLE_READ
            isReadOnly = true
        }

    override fun read(
        accommodationId: String,
        cutoff: Instant,
    ): List<BusinessDayIssue> =
        try {
            requireNotNull(snapshots.execute { delegate.read(accommodationId, cutoff) })
        } catch (_: DataAccessException) {
            unavailable()
        } catch (_: TransactionException) {
            unavailable()
        }

    private fun unavailable(): Nothing =
        throw FinanceOperationException(
            "FINANCE_UNAVAILABLE",
            FinanceOperationFailureKind.UNAVAILABLE,
            "Operational closing snapshot is unavailable",
        )
}
