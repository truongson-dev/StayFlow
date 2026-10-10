package com.diid.stayflow.staff.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.JdbcTypeCode
import org.hibernate.type.SqlTypes
import java.time.Instant

@Entity
@Table(name = "staff_activities")
open class StaffActivityJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String = "",
    @field:Column(name = "staff_id", columnDefinition = "text")
    open var staffId: String = "",
    @field:Column(name = "shift_id", columnDefinition = "text")
    open var shiftId: String? = null,
    @field:Column(name = "action", columnDefinition = "text")
    open var action: String = "",
    @field:Column(name = "target_type", columnDefinition = "text")
    open var targetType: String = "",
    @field:Column(name = "target_id", columnDefinition = "text")
    open var targetId: String? = null,
    @field:JdbcTypeCode(SqlTypes.JSON)
    @field:Column(name = "details", columnDefinition = "jsonb")
    open var details: Map<String, String> = emptyMap(),
    @field:Column(name = "occurred_at")
    open var occurredAt: Instant = Instant.EPOCH,
)
