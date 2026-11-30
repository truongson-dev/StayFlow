package com.diid.stayflow.authorization.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.JdbcTypeCode
import org.hibernate.type.SqlTypes
import java.time.Instant

@Entity
@Table(name = "authorization_permissions")
open class PermissionJpaEntity(
    @field:Id
    @field:Column(name = "code", columnDefinition = "text")
    open var code: String = "",
    @field:Column(name = "domain_code", columnDefinition = "text")
    open var domainCode: String = "",
    @field:Column(name = "name", columnDefinition = "text")
    open var name: String = "",
    @field:Column(name = "description", columnDefinition = "text")
    open var description: String? = null,
    @field:Column(name = "staff_assignable")
    open var staffAssignable: Boolean = false,
    @field:Column(name = "is_active")
    open var active: Boolean = true,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
    @field:Column(name = "requires_work_shift")
    open var requiresWorkShift: Boolean = false,
)
