package com.diid.stayflow.task.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "request_attachments")
open class TaskAttachmentJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String = "",
    @field:Column(name = "request_id", columnDefinition = "text")
    open var taskId: String = "",
    @field:Column(name = "uploaded_by_staff_id", columnDefinition = "text")
    open var staffId: String? = null,
    @field:Column(name = "uploaded_by_reservation_id", columnDefinition = "text")
    open var reservationId: String? = null,
    @field:Column(name = "purpose", columnDefinition = "text")
    open var purpose: String = "",
    @field:Column(name = "original_filename", columnDefinition = "text")
    open var filename: String? = null,
    @field:Column(name = "media_type", columnDefinition = "text")
    open var mediaType: String = "",
    @field:Column(name = "size_bytes")
    open var sizeBytes: Long = 0,
    @field:Column(name = "storage_key", columnDefinition = "text")
    open var storageKey: String = "",
    @field:Column(name = "uploaded_at")
    open var uploadedAt: Instant = Instant.EPOCH,
)
