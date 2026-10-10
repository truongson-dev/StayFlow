package com.diid.stayflow.property.adapter.outbound.persistence.entity
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "room_statuses")
open class RoomStatusJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String = "",
    @field:Column(name = "code", columnDefinition = "text")
    open var code: String = "",
    @field:Column(name = "name", columnDefinition = "text")
    open var name: String = "",
    @field:Column(name = "description", columnDefinition = "text")
    open var description: String? = null,
    @field:Column(name = "sort_order")
    open var sortOrder: Int = 0,
    @field:Column(name = "is_active")
    open var isActive: Boolean = true,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
)
