package com.diid.stayflow.support.adapter.outbound.persistence

import com.diid.stayflow.support.adapter.outbound.persistence.entity.SupportAttachmentJpaEntity
import com.diid.stayflow.support.adapter.outbound.persistence.mapper.SupportAttachmentPersistenceMapper
import com.diid.stayflow.support.domain.model.SupportAttachment
import com.diid.stayflow.support.domain.port.outbound.SupportAttachmentRepository
import jakarta.persistence.EntityManager

class JpaSupportAttachmentRepository(
    private val em: EntityManager,
    private val mapper: SupportAttachmentPersistenceMapper,
) : SupportAttachmentRepository {
    override fun list(
        ticketId: String,
        messageId: String?,
    ): List<SupportAttachment> {
        val query =
            em
                .createQuery(
                    "select a from SupportAttachmentJpaEntity a where a.ticketId = :ticket and " +
                        (
                            if (messageId ==
                                null
                            ) {
                                "a.messageId is null"
                            } else {
                                "a.messageId = :message"
                            }
                        ) + " order by a.createdAt, a.id",
                    SupportAttachmentJpaEntity::class.java,
                ).setParameter("ticket", ticketId)
        if (messageId != null) query.setParameter("message", messageId)
        return query.resultList.map(mapper::domain)
    }

    override fun find(id: String) = em.find(SupportAttachmentJpaEntity::class.java, id)?.let(mapper::domain)

    override fun save(attachment: SupportAttachment): SupportAttachment {
        em.persist(mapper.entity(attachment))
        em.flush()
        return attachment
    }
}
