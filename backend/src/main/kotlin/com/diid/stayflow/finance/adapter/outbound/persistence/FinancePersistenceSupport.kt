package com.diid.stayflow.finance.adapter.outbound.persistence

import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinanceSlice
import com.diid.stayflow.finance.domain.port.outbound.RowLock
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType
import jakarta.persistence.TypedQuery

class JpaFinanceLocks(
    private val em: EntityManager,
) : FinanceLocks {
    override fun acquire(
        accommodationId: String,
        key: String,
    ) {
        em
            .createNativeQuery("select 1 from (select pg_advisory_xact_lock(hashtext(:scope), hashtext(:key))) l")
            .setParameter("scope", accommodationId)
            .setParameter("key", key)
            .singleResult
    }
}

internal fun RowLock.mode(): LockModeType? =
    when (this) {
        RowLock.NONE -> null
        RowLock.SHARE -> LockModeType.PESSIMISTIC_READ
        RowLock.UPDATE -> LockModeType.PESSIMISTIC_WRITE
    }

/** Locks the selected row and refreshes an instance the persistence context may already hold. */
internal fun <T : Any> EntityManager.first(
    query: TypedQuery<T>,
    lock: RowLock,
): T? {
    val mode = lock.mode()
    if (mode != null) query.lockMode = mode
    return query
        .setMaxResults(1)
        .resultList
        .firstOrNull()
        ?.also { if (mode != null) refresh(it, mode) }
}

/** Reads one row beyond the page to answer `hasNext`. */
internal fun <T : Any, R> TypedQuery<T>.slice(
    page: FinancePage,
    transform: (T) -> R,
): FinanceSlice<R> {
    val rows = setFirstResult(page.offset.toInt()).setMaxResults(page.size + 1).resultList
    return FinanceSlice(rows.take(page.size).map(transform), page.page, page.size, rows.size > page.size)
}

/** Names the violated constraint of a failed flush, if the database reported one. */
internal fun constraintOf(failure: Throwable): String? =
    generateSequence(failure) { it.cause }
        .filterIsInstance<org.hibernate.exception.ConstraintViolationException>()
        .firstOrNull()
        ?.constraintName
