package com.diid.stayflow.authentication.domain.model

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import java.time.Instant

/**
 * One refresh token for a user account. Rotating it creates a replacement.
 * familyId groups tokens from the same sign-in so reusing an old token can invalidate the whole group.
 */
class RefreshSession private constructor(
    val id: String,
    val subject: Subject,
    val refreshJti: String,
    val familyId: String,
    val tokenHash: String,
    val issuedAt: Instant,
    val rotatedAt: Instant? = null,
    val revokedAt: Instant? = null,
    val replacedByJti: String? = null,
    val createdAt: Instant = issuedAt,
    val updatedAt: Instant = issuedAt,
    val revokePermissionsVerifiedAt: Instant? = null,
    val roomActivationVerifiedAt: Instant? = null,
) {
    init {
        require(subject.type != SubjectType.GUEST) { "Reservations cannot own human refresh sessions" }
        require(listOf(id, refreshJti, familyId, tokenHash).all(String::isNotBlank)) { "Refresh session identifiers and hash are required" }
        require(!issuedAt.isBefore(createdAt) && !updatedAt.isBefore(createdAt)) { "Session timestamps cannot precede creation" }
        require(rotatedAt == null || !rotatedAt.isBefore(issuedAt)) { "Rotation cannot precede issuance" }
        require(revokedAt == null || !revokedAt.isBefore(issuedAt)) { "Revocation cannot precede issuance" }
        require((rotatedAt == null) == (replacedByJti == null)) { "Rotation must identify its replacement" }
        require(
            replacedByJti == null || (replacedByJti.isNotBlank() && replacedByJti != refreshJti),
        ) { "Rotation needs a new token identifier" }
    }

    fun isReplay(): Boolean = rotatedAt != null || revokedAt != null

    fun requireUsable(now: Instant): RefreshSession {
        if (isReplay() || now.isBefore(issuedAt)) throw IdentityAuthenticationException()
        return this
    }

    fun requireOwnedBy(expected: Subject): RefreshSession {
        if (subject != expected) throw IdentityAuthenticationException()
        return this
    }

    /** Refresh rotation does not invalidate an in-flight access grant; expiry and family revocation still do. */
    fun requireAccess(
        grant: AccessGrant,
        now: Instant,
    ): RefreshSession {
        grant.requireUnexpired(now)
        requireOwnedBy(grant.subject)
        if (id != grant.sessionId) throw IdentityAuthenticationException()
        if (revokedAt != null || now.isBefore(issuedAt)) {
            throw IdentityAuthenticationException()
        }
        return this
    }

    /** Keep the replacement reference so replay can be distinguished from a token that was never issued. */
    fun rotate(
        nextJti: String,
        now: Instant,
    ): RefreshSession {
        requireUsable(now)
        return RefreshSession(
            id,
            subject,
            refreshJti,
            familyId,
            tokenHash,
            issuedAt,
            now,
            revokedAt,
            nextJti,
            createdAt,
            now,
            revokePermissionsVerifiedAt,
            roomActivationVerifiedAt,
        )
    }

    fun revoke(now: Instant): RefreshSession {
        require(!now.isBefore(issuedAt)) { "Revocation cannot precede issuance" }
        return if (revokedAt != null) {
            this
        } else {
            RefreshSession(
                id,
                subject,
                refreshJti,
                familyId,
                tokenHash,
                issuedAt,
                rotatedAt,
                now,
                replacedByJti,
                createdAt,
                now,
                revokePermissionsVerifiedAt,
                roomActivationVerifiedAt,
            )
        }
    }

    /** Called only after successful OTP consumption, or when inheriting the same sign-in family. */
    fun withRevokePermissionsVerification(
        verifiedAt: Instant,
        now: Instant,
    ): RefreshSession {
        requireUsable(now)
        require(!verifiedAt.isAfter(now)) { "Verification cannot be in the future" }
        return RefreshSession(
            id,
            subject,
            refreshJti,
            familyId,
            tokenHash,
            issuedAt,
            rotatedAt,
            revokedAt,
            replacedByJti,
            createdAt,
            now,
            verifiedAt,
            roomActivationVerifiedAt,
        )
    }

    /** Same one-login scope as revoke verification; each action keeps its own stamp. */
    fun withRoomActivationVerification(
        verifiedAt: Instant,
        now: Instant,
    ): RefreshSession {
        requireUsable(now)
        require(!verifiedAt.isAfter(now)) { "Verification cannot be in the future" }
        return RefreshSession(
            id,
            subject,
            refreshJti,
            familyId,
            tokenHash,
            issuedAt,
            rotatedAt,
            revokedAt,
            replacedByJti,
            createdAt,
            now,
            revokePermissionsVerifiedAt,
            verifiedAt,
        )
    }

    override fun equals(other: Any?): Boolean =
        other is RefreshSession &&
            id == other.id && subject == other.subject && refreshJti == other.refreshJti && familyId == other.familyId &&
            tokenHash == other.tokenHash && issuedAt == other.issuedAt &&
            rotatedAt == other.rotatedAt && revokedAt == other.revokedAt && replacedByJti == other.replacedByJti &&
            createdAt == other.createdAt && updatedAt == other.updatedAt &&
            revokePermissionsVerifiedAt == other.revokePermissionsVerifiedAt &&
            roomActivationVerifiedAt == other.roomActivationVerifiedAt

    override fun hashCode(): Int =
        listOf(
            id,
            subject,
            refreshJti,
            familyId,
            tokenHash,
            issuedAt,
            rotatedAt,
            revokedAt,
            replacedByJti,
            createdAt,
            updatedAt,
            revokePermissionsVerifiedAt,
            roomActivationVerifiedAt,
        ).hashCode()

    companion object {
        fun issue(
            id: String,
            subject: Subject,
            refreshJti: String,
            familyId: String,
            tokenHash: String,
            now: Instant,
        ): RefreshSession =
            RefreshSession(
                id,
                subject,
                refreshJti,
                familyId,
                tokenHash,
                now,
                null,
                null,
                null,
                now,
                now,
            )

        /** Persistence restores rotation and revocation history, including revoked sessions. */
        internal fun rehydrate(
            id: String,
            subject: Subject,
            refreshJti: String,
            familyId: String,
            tokenHash: String,
            issuedAt: Instant,
            rotatedAt: Instant?,
            revokedAt: Instant?,
            replacedByJti: String?,
            createdAt: Instant,
            updatedAt: Instant,
            revokePermissionsVerifiedAt: Instant? = null,
            roomActivationVerifiedAt: Instant? = null,
        ): RefreshSession =
            RefreshSession(
                id,
                subject,
                refreshJti,
                familyId,
                tokenHash,
                issuedAt,
                rotatedAt,
                revokedAt,
                replacedByJti,
                createdAt,
                updatedAt,
                revokePermissionsVerifiedAt,
                roomActivationVerifiedAt,
            )
    }
}
