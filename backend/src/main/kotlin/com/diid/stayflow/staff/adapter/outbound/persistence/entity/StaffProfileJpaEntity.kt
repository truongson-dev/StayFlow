package com.diid.stayflow.staff.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "accommodation_staffs")
open class StaffProfileJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String = "",
    @field:Column(name = "email", columnDefinition = "text")
    open var email: String = "",
    @field:Column(name = "name", columnDefinition = "text")
    open var name: String = "",
    @field:Column(name = "phone", columnDefinition = "text")
    open var phone: String? = null,
    @field:Column(name = "is_active")
    open var active: Boolean = true,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
)
