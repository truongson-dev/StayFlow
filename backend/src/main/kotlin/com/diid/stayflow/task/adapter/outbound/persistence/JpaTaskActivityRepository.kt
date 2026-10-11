package com.diid.stayflow.task.adapter.outbound.persistence

import com.diid.stayflow.task.adapter.outbound.persistence.entity.TaskActivityJpaEntity
import com.diid.stayflow.task.domain.model.TaskActivity
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import jakarta.persistence.EntityManager

class JpaTaskActivityRepository(
    private val em: EntityManager,
) : TaskActivityRepository {
    override fun removedAttachmentIds(
        scope: String,
        taskId: String,
    ): Set<String> =
        em
            .createQuery(
                "select a from TaskActivityJpaEntity a where a.accommodationId = :scope and a.taskId = :task and a.action = 'edited'",
                TaskActivityJpaEntity::class.java,
            ).setParameter("scope", scope)
            .setParameter("task", taskId)
            .resultList
            .flatMap {
                it.details["removedAttachmentIds"]
                    .orEmpty()
                    .split(',')
                    .filter(String::isNotBlank)
            }.toSet()

    override fun latestEdits(
        scope: String,
        taskIds: Set<String>,
    ): Map<String, TaskActivity> {
        if (taskIds.isEmpty()) return emptyMap()
        return em
            .createQuery(
                "select a from TaskActivityJpaEntity a where a.accommodationId = :scope and a.taskId " +
                    "in :ids and a.action = 'edited' and not exists (select b.id from " +
                    "TaskActivityJpaEntity b where b.accommodationId = a.accommodationId and b.taskId = " +
                    "a.taskId and b.action = 'edited' and b.occurredAt > a.occurredAt)",
                TaskActivityJpaEntity::class.java,
            ).setParameter("scope", scope)
            .setParameter("ids", taskIds)
            .resultList
            .associate { it.taskId to it.domain() }
    }

    override fun append(activity: TaskActivity) {
        em.persist(activity.entity())
        em.flush()
    }

    override fun list(
        scope: String,
        taskId: String,
        offset: Int,
        limit: Int,
    ) = em
        .createQuery(
            "select a from TaskActivityJpaEntity a where a.accommodationId = :scope and a.taskId " +
                "= :task order by a.occurredAt desc, a.id desc",
            TaskActivityJpaEntity::class.java,
        ).setParameter("scope", scope)
        .setParameter("task", taskId)
        .setFirstResult(offset)
        .setMaxResults(limit)
        .resultList
        .map {
            it.domain()
        }
}
