package com.diid.stayflow.authentication.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.JdbcTypeCode
import org.hibernate.type.SqlTypes
import java.time.Instant

/** Maps auth_challenges; the application resolves the account reference instead of using a JPA relationship. */
@Entity
@Table(name = "auth_challenges")
open class OtpChallengeJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "subject_type", columnDefinition = "text")
    open var subjectType: String = "",
    @field:Column(name = "subject_id", columnDefinition = "text")
    open var subjectId: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String? = null,
    @field:Column(name = "purpose", columnDefinition = "text")
    open var purpose: String = "",
    @field:Column(name = "secret_hash", columnDefinition = "text")
    open var secretHash: String = "",
    @field:Column(name = "action_digest", columnDefinition = "text")
    open var actionDigest: String? = null,
    @field:Column(name = "scope_operation", nullable = false, columnDefinition = "text")
    open var scopeOperation: String = "account",
    @field:Column(name = "scope_target_id", nullable = false, columnDefinition = "text")
    open var scopeTargetId: String = "",
    @field:Column(name = "attempt_count")
    open var attemptCount: Int = 0,
    @field:Column(name = "expires_at")
    open var expiresAt: Instant = Instant.EPOCH,
    @field:Column(name = "resend_available_at")
    open var resendAvailableAt: Instant = Instant.EPOCH,
    @field:Column(name = "consumed_at")
    open var consumedAt: Instant? = null,
    @field:Column(name = "invalidated_at")
    open var invalidatedAt: Instant? = null,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
)
