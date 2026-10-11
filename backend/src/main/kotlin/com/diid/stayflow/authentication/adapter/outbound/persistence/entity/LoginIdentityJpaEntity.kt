package com.diid.stayflow.authentication.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

/** The shared credential of one normalized email; Owner, Staff and Agency accounts reference it. */
@Entity
@Table(name = "auth_login_identities")
open class LoginIdentityJpaEntity(
    @field:Id @field:Column(name = "id", columnDefinition = "text") open var id: String = "",
    @field:Column(name = "email", columnDefinition = "text") open var email: String = "",
    @field:Column(name = "password_hash", columnDefinition = "text") open var passwordHash: String = "",
    @field:Column(name = "created_at") open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at") open var updatedAt: Instant = Instant.EPOCH,
)
