package com.diid.stayflow.staff.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "staff_work_shifts")
open class WorkShiftJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String = "",
    @field:Column(name = "staff_id", columnDefinition = "text")
    open var staffId: String = "",
    @field:Column(name = "started_at")
    open var startedAt: Instant = Instant.EPOCH,
    @field:Column(name = "expected_end_at")
    open var expectedEndAt: Instant = Instant.EPOCH,
    @field:Column(name = "ended_at")
    open var endedAt: Instant? = null,
    @field:Column(name = "end_reason", columnDefinition = "text")
    open var endReason: String? = null,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
)
