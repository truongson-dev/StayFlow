package com.diid.stayflow.task.adapter.outbound.persistence

import com.diid.stayflow.task.adapter.outbound.persistence.entity.TaskJpaEntity
import com.diid.stayflow.task.application.port.outbound.OpenTaskFactsReader
import com.diid.stayflow.task.application.result.OpenTaskFactResult
import com.diid.stayflow.task.domain.model.TaskStatus
import jakarta.persistence.EntityManager
import java.time.Instant

class JpaOpenTaskFactsReader(
    private val em: EntityManager,
) : OpenTaskFactsReader {
    private val closed =
        listOf(TaskStatus.COMPLETED, TaskStatus.CANCELLED_BY_GUEST, TaskStatus.CANCELLED_BY_RECEPTION).map { it.code }

    override fun countOpenByCategory(accommodationId: String): Map<String, Long> =
        em
            .createQuery(
                "select t.category, count(t) from TaskJpaEntity t where t.accommodationId = :scope " +
                    "and t.status not in :closed group by t.category",
                Array<Any>::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("closed", closed)
            .resultList
            .associate { it[0] as String to it[1] as Long }

    override fun oldestOpen(
        accommodationId: String,
        categories: Set<String>,
        createdBefore: Instant,
        limit: Int,
        openAt: Instant?,
    ): List<OpenTaskFactResult> {
        if (categories.isEmpty()) return emptyList()
        val query =
            em
                .createQuery(
                    "select t from TaskJpaEntity t where t.accommodationId = :scope and ${openPredicate(openAt)} " +
                        "and t.category in :categories and t.createdAt < :before order by t.createdAt, t.id",
                    TaskJpaEntity::class.java,
                ).setParameter("scope", accommodationId)
                .setParameter("closed", closed)
                .setParameter("categories", categories)
                .setParameter("before", createdBefore)
        openAt?.let { query.setParameter("closing", CLOSING).setParameter("at", it) }
        return query
            .setMaxResults(limit)
            .resultList
            .map { OpenTaskFactResult(it.id, it.category, it.status, it.roomId, it.createdAt) }
    }

    override fun countStale(
        accommodationId: String,
        categories: Set<String>,
        createdBefore: Instant,
        openAt: Instant?,
    ): Long {
        if (categories.isEmpty()) return 0
        val query =
            em
                .createQuery(
                    "select count(t) from TaskJpaEntity t where t.accommodationId = :scope and ${openPredicate(openAt)} " +
                        "and t.category in :categories and t.createdAt < :before",
                    java.lang.Long::class.java,
                ).setParameter("scope", accommodationId)
                .setParameter("closed", closed)
                .setParameter("categories", categories)
                .setParameter("before", createdBefore)
        openAt?.let { query.setParameter("closing", CLOSING).setParameter("at", it) }
        return query.singleResult.toLong()
    }

    private fun openPredicate(openAt: Instant?): String =
        if (openAt == null) {
            "t.status not in :closed"
        } else {
            // A task closed after openAt was open then; one closed without a closing activity is not counted.
            "(t.status not in :closed or exists (select 1 from TaskActivityJpaEntity a where a.taskId = t.id " +
                "and a.action in :closing and a.occurredAt > :at)) and not exists (select 1 from TaskActivityJpaEntity a " +
                "where a.taskId = t.id and a.action in :closing and a.occurredAt <= :at)"
        }

    private companion object {
        /** History actions that close a task: completion, a reception cancel and a guest or checkout withdrawal. */
        val CLOSING = listOf("complete", "cancel", "withdraw")
    }
}
