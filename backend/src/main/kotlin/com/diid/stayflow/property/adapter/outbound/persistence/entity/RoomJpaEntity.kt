package com.diid.stayflow.property.adapter.outbound.persistence.entity
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "rooms")
open class RoomJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String = "",
    @field:Column(name = "code", columnDefinition = "text")
    open var code: String = "",
    @field:Column(name = "name", columnDefinition = "text")
    open var name: String? = null,
    @field:Column(name = "room_type_id", columnDefinition = "text")
    open var roomTypeId: String = "",
    @field:Column(name = "floor_id", columnDefinition = "text")
    open var floorId: String = "",
    @field:Column(name = "room_status_id", columnDefinition = "text")
    open var roomStatusId: String = "",
    @field:Column(name = "is_active")
    open var isActive: Boolean = true,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
    @field:Column(name = "status_generation")
    open var statusGeneration: Long = 0,
)
