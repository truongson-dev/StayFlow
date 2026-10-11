package com.diid.stayflow.authentication.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.JdbcTypeCode
import org.hibernate.type.SqlTypes
import java.time.Instant

/** Stores refresh hashes and session history; raw refresh secrets and guest sessions are not stored here. */
@Entity
@Table(name = "auth_refresh_sessions")
open class RefreshSessionJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "subject_type", columnDefinition = "text")
    open var subjectType: String = "",
    @field:Column(name = "subject_id", columnDefinition = "text")
    open var subjectId: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String? = null,
    @field:Column(name = "refresh_jti", columnDefinition = "text")
    open var refreshJti: String = "",
    @field:Column(name = "family_id", columnDefinition = "text")
    open var familyId: String = "",
    @field:Column(name = "token_hash", columnDefinition = "text")
    open var tokenHash: String = "",
    @field:Column(name = "issued_at")
    open var issuedAt: Instant = Instant.EPOCH,
    @field:Column(name = "rotated_at")
    open var rotatedAt: Instant? = null,
    @field:Column(name = "revoked_at")
    open var revokedAt: Instant? = null,
    @field:Column(name = "replaced_by_jti", columnDefinition = "text")
    open var replacedByJti: String? = null,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
    @field:Column(name = "revoke_permissions_verified_at")
    open var revokePermissionsVerifiedAt: Instant? = null,
    @field:Column(name = "room_activation_verified_at")
    open var roomActivationVerifiedAt: Instant? = null,
)
