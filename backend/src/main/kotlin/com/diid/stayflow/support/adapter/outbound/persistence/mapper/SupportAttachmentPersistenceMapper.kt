package com.diid.stayflow.support.adapter.outbound.persistence.mapper

import com.diid.stayflow.support.adapter.outbound.persistence.entity.SupportAttachmentJpaEntity
import com.diid.stayflow.support.domain.model.SupportAttachment

class SupportAttachmentPersistenceMapper {
    fun domain(e: SupportAttachmentJpaEntity) =
        SupportAttachment(e.id, e.ticketId, e.messageId, e.storageKey, e.originalFilename, e.contentType, e.sizeBytes, e.createdAt)

    fun entity(a: SupportAttachment) =
        SupportAttachmentJpaEntity(a.id, a.ticketId, a.messageId, a.storageKey, a.originalFilename, a.contentType, a.sizeBytes, a.createdAt)
}
