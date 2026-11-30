package com.diid.stayflow.task.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "requests")
open class TaskJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    // Never rewritten: an UPDATE that sets a key column of requests_u1 (id, accommodation_id) locks the row against the
    // foreign-key checks of rows that point at the task, such as a notification the push worker is updating.
    @field:Column(name = "accommodation_id", columnDefinition = "text", updatable = false)
    open var accommodationId: String = "",
    @field:Column(name = "room_id", columnDefinition = "text")
    open var roomId: String? = null,
    @field:Column(name = "reservation_id", columnDefinition = "text")
    open var reservationId: String? = null,
    @field:Column(name = "category", columnDefinition = "text")
    open var category: String = "",
    @field:Column(name = "content", columnDefinition = "text")
    open var content: String = "",
    @field:Column(name = "status", columnDefinition = "text")
    open var status: String = "",
    @field:Column(name = "created_by_staff_id", columnDefinition = "text")
    open var createdByStaffId: String? = null,
    @field:Column(name = "origin", columnDefinition = "text")
    open var origin: String = "",
    @field:Column(name = "owner_staff_id", columnDefinition = "text")
    open var ownerStaffId: String? = null,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
    @field:Column(name = "reminded_at")
    open var remindedAt: Instant? = null,
    @field:Column(name = "escalated_at")
    open var escalatedAt: Instant? = null,
    @field:Column(name = "case_kind", columnDefinition = "text")
    open var caseKind: String? = null,
    @field:Column(name = "case_id", columnDefinition = "text")
    open var caseId: String? = null,
    @field:Column(name = "room_status_generation")
    open var roomStatusGeneration: Long? = null,
    @field:Column(name = "processing_started_at")
    open var processingStartedAt: Instant? = null,
    @field:Column(name = "processing_reminder_at")
    open var processingReminderAt: Instant? = null,
    @field:Column(name = "processing_deadline_at")
    open var processingDeadlineAt: Instant? = null,
    @field:Column(name = "processing_reminded_at")
    open var processingRemindedAt: Instant? = null,
    @field:Column(name = "processing_escalated_at")
    open var processingEscalatedAt: Instant? = null,
    @field:Column(name = "waiting_pause_millis")
    open var waitingPauseMillis: Long = 0,
    @field:Column(name = "deferred_at")
    open var deferredAt: Instant? = null,
    @field:Column(name = "deferred_until")
    open var deferredUntil: Instant? = null,
    @field:Column(name = "inspection_for_task_id", columnDefinition = "text")
    open var inspectionForTaskId: String? = null,
)
