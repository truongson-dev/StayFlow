package com.diid.stayflow.task.adapter.outbound.persistence

import com.diid.stayflow.task.adapter.outbound.persistence.entity.TaskAttachmentJpaEntity
import com.diid.stayflow.task.domain.model.TaskAttachment
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import jakarta.persistence.EntityManager

class JpaTaskAttachmentRepository(
    private val em: EntityManager,
) : TaskAttachmentRepository {
    override fun save(attachment: TaskAttachment) {
        em.persist(attachment.entity())
        em.flush()
    }

    override fun find(
        scope: String,
        taskId: String,
        id: String,
    ) = em
        .createQuery(
            "select a from TaskAttachmentJpaEntity a where a.accommodationId = :scope and a.taskId = :task and a.id = :id",
            TaskAttachmentJpaEntity::class.java,
        ).setParameter("scope", scope)
        .setParameter("task", taskId)
        .setParameter("id", id)
        .resultList
        .firstOrNull()
        ?.domain()

    override fun list(
        scope: String,
        taskId: String,
    ) = em
        .createQuery(
            "select a from TaskAttachmentJpaEntity a where a.accommodationId = :scope and a.taskId = :task order by a.uploadedAt, a.id",
            TaskAttachmentJpaEntity::class.java,
        ).setParameter("scope", scope)
        .setParameter("task", taskId)
        .resultList
        .map {
            it.domain()
        }
}
