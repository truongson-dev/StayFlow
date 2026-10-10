package com.diid.stayflow.task.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "request_activities")
open class TaskActivityJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String = "",
    @field:Column(name = "request_id", columnDefinition = "text")
    open var taskId: String = "",
    @field:Column(name = "actor_staff_id", columnDefinition = "text")
    open var staffId: String? = null,
    @field:Column(name = "actor_reservation_id", columnDefinition = "text")
    open var reservationId: String? = null,
    @field:Column(name = "action", columnDefinition = "text")
    open var action: String = "",
    @field:org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.JSON)
    @field:Column(name = "details", columnDefinition = "jsonb")
    open var details: Map<String, String> = emptyMap(),
    @field:Column(name = "occurred_at")
    open var occurredAt: Instant = Instant.EPOCH,
    @field:Column(name = "routing_reason", columnDefinition = "text")
    open var routingReason: String? = null,
    @field:Column(name = "routing_threshold_minutes")
    open var routingThresholdMinutes: Int? = null,
)
