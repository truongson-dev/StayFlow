package com.diid.stayflow.support.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "support_attachments")
open class SupportAttachmentJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "ticket_id", columnDefinition = "text")
    open var ticketId: String = "",
    @field:Column(name = "message_id", columnDefinition = "text")
    open var messageId: String? = null,
    @field:Column(name = "storage_key", columnDefinition = "text")
    open var storageKey: String = "",
    @field:Column(name = "original_filename", columnDefinition = "text")
    open var originalFilename: String = "",
    @field:Column(name = "content_type", columnDefinition = "text")
    open var contentType: String = "",
    @field:Column(name = "size_bytes")
    open var sizeBytes: Long = 0,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
)
