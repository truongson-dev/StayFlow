package com.diid.stayflow.authentication.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.JdbcTypeCode
import org.hibernate.type.SqlTypes
import java.time.Instant

/** Maps owner accounts and retains is_active so the domain can reject inactive accounts. */
@Entity
@Table(name = "admins")
open class AdminAccountJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "email", columnDefinition = "text")
    open var email: String = "",
    @field:Column(name = "password_hash", columnDefinition = "text")
    open var passwordHash: String = "",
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
    @field:Column(name = "role", columnDefinition = "text")
    open var role: String = "",
)
