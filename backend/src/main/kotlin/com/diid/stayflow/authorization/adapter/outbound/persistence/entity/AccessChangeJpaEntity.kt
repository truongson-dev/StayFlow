package com.diid.stayflow.authorization.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.JdbcTypeCode
import org.hibernate.type.SqlTypes
import java.time.Instant

@Entity
@Table(name = "authorization_changes")
open class AccessChangeJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String = "",
    @field:Column(name = "target_staff_id", columnDefinition = "text")
    open var targetStaffId: String = "",
    @field:Column(name = "actor_type", columnDefinition = "text")
    open var actorType: String = "",
    @field:Column(name = "actor_id", columnDefinition = "text")
    open var actorId: String = "",
    @field:Column(name = "action", columnDefinition = "text")
    open var action: String = "",
    @field:JdbcTypeCode(SqlTypes.JSON)
    @field:Column(name = "before_state")
    open var beforeState: Map<String, List<String>> = emptyMap(),
    @field:JdbcTypeCode(SqlTypes.JSON)
    @field:Column(name = "after_state")
    open var afterState: Map<String, List<String>> = emptyMap(),
    @field:Column(name = "revision")
    open var revision: Long = 0,
    @field:Column(name = "occurred_at")
    open var occurredAt: Instant = Instant.EPOCH,
)
