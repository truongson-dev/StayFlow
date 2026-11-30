package com.diid.stayflow.authentication.domain.model

import com.diid.stayflow.authentication.domain.exception.OtpCooldownException
import java.time.Duration
import java.time.Instant

/**
 * Tracks a hashed OTP until it is consumed once or invalidated.
 * Transitions return a new state and take an explicit time; the domain neither writes to a database nor reads a clock.
 */
class OtpChallenge private constructor(
    val id: String,
    val subject: Subject,
    val purpose: ChallengePurpose,
    val secretHash: String,
    val actionDigest: String?,
    val scope: VerificationScope,
    val attemptCount: Int,
    val expiresAt: Instant,
    val resendAvailableAt: Instant,
    val consumedAt: Instant? = null,
    val invalidatedAt: Instant? = null,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        scope.requirePurpose(purpose)
        require(id.isNotBlank() && secretHash.isNotBlank()) { "OTP needs an identifier and secret hash" }
        require(
            when (subject.type) {
                SubjectType.STAFF, SubjectType.OWNER, SubjectType.AGENCY, SubjectType.ADMIN -> true
                SubjectType.GUEST -> false
            },
        ) { "OTP purpose is not supported for this account type" }
        require(attemptCount >= 0) { "Attempt count cannot be negative" }
        require(expiresAt.isAfter(createdAt)) { "OTP expiry must follow creation" }
        require(!resendAvailableAt.isBefore(createdAt)) { "Cooldown cannot precede creation" }
        require(!updatedAt.isBefore(createdAt)) { "Update cannot precede creation" }
        require(consumedAt == null || !consumedAt.isBefore(createdAt)) { "Consumption cannot precede creation" }
        require(invalidatedAt == null || !invalidatedAt.isBefore(createdAt)) { "Invalidation cannot precede creation" }
    }

    /**
     * A consumed code has already proved the mailbox, so the next request is not spam and needs no wait.
     * Password-reset IDs are deterministic per minute (anti-enumeration), so a new code would reuse the consumed ID;
     * that purpose keeps its short minute-bucket cooldown.
     */
    fun resendAllowed(now: Instant): Boolean =
        (consumedAt != null && purpose != ChallengePurpose.PASSWORD_RESET) || !now.isBefore(resendAvailableAt)

    /** Reuse only a code that can still authorize the intended action; never clear a retry limit to issue another. */
    fun reuseDuringCooldown(
        actionMatches: Boolean,
        now: Instant,
    ): OtpChallenge? {
        if (resendAllowed(now)) return null
        if (isPending(now) && actionDigest != null && actionMatches) return this
        val remaining = Duration.between(now, resendAvailableAt)
        val retrySeconds = remaining.seconds + if (remaining.nano > 0) 1 else 0
        throw OtpCooldownException(resendAvailableAt, retrySeconds)
    }

    private fun isPending(now: Instant): Boolean =
        !now.isBefore(createdAt) && consumedAt == null &&
            invalidatedAt == null && expiresAt.isAfter(now) && attemptCount < MAX_ATTEMPTS

    /** Save the updated failure state even when accepted=false; otherwise retries would never reach the attempt limit. */
    fun attempt(
        expectedPurpose: ChallengePurpose,
        secretMatches: Boolean,
        actionMatches: Boolean,
        now: Instant,
    ): OtpAttempt {
        if (purpose != expectedPurpose || !isPending(now)) return OtpAttempt(this, false)
        if (!secretMatches) {
            val attempts = attemptCount + 1
            return OtpAttempt(
                OtpChallenge(
                    id,
                    subject,
                    purpose,
                    secretHash,
                    actionDigest,
                    scope,
                    attempts,
                    expiresAt,
                    resendAvailableAt,
                    consumedAt,
                    if (attempts >= MAX_ATTEMPTS) now else null,
                    createdAt,
                    now,
                ),
                false,
            )
        }
        if (!actionMatches) return OtpAttempt(invalidate(now), false)
        return OtpAttempt(
            OtpChallenge(
                id,
                subject,
                purpose,
                secretHash,
                actionDigest,
                scope,
                attemptCount,
                expiresAt,
                resendAvailableAt,
                now,
                invalidatedAt,
                createdAt,
                now,
            ),
            true,
        )
    }

    /** Invalidation is safe to repeat and leaves consumed or already invalidated challenges unchanged. */
    fun invalidate(now: Instant): OtpChallenge {
        require(!now.isBefore(createdAt)) { "Invalidation cannot precede creation" }
        return if (consumedAt != null || invalidatedAt != null) {
            this
        } else {
            OtpChallenge(
                id,
                subject,
                purpose,
                secretHash,
                actionDigest,
                scope,
                attemptCount,
                expiresAt,
                resendAvailableAt,
                consumedAt,
                now,
                createdAt,
                now,
            )
        }
    }

    override fun equals(other: Any?): Boolean =
        other is OtpChallenge &&
            id == other.id && subject == other.subject && purpose == other.purpose && secretHash == other.secretHash &&
            actionDigest == other.actionDigest && scope == other.scope && attemptCount == other.attemptCount &&
            expiresAt == other.expiresAt &&
            resendAvailableAt == other.resendAvailableAt && consumedAt == other.consumedAt &&
            invalidatedAt == other.invalidatedAt && createdAt == other.createdAt && updatedAt == other.updatedAt

    override fun hashCode(): Int =
        listOf(
            id,
            subject,
            purpose,
            secretHash,
            actionDigest,
            scope,
            attemptCount,
            expiresAt,
            resendAvailableAt,
            consumedAt,
            invalidatedAt,
            createdAt,
            updatedAt,
        ).hashCode()

    companion object {
        const val MAX_ATTEMPTS = 5

        fun issue(
            id: String,
            subject: Subject,
            purpose: ChallengePurpose,
            secretHash: String,
            actionDigest: String,
            now: Instant,
            expiresAt: Instant,
            resendAvailableAt: Instant,
            scope: VerificationScope,
        ): OtpChallenge =
            OtpChallenge(
                id,
                subject,
                purpose,
                secretHash,
                actionDigest,
                scope,
                0,
                expiresAt,
                resendAvailableAt,
                null,
                null,
                now,
                now,
            )

        /** Persistence restores historical state without applying today's issuance policy. */
        internal fun rehydrate(
            id: String,
            subject: Subject,
            purpose: ChallengePurpose,
            secretHash: String,
            actionDigest: String?,
            attemptCount: Int,
            expiresAt: Instant,
            resendAvailableAt: Instant,
            consumedAt: Instant?,
            invalidatedAt: Instant?,
            createdAt: Instant,
            updatedAt: Instant,
            scope: VerificationScope,
        ): OtpChallenge =
            OtpChallenge(
                id,
                subject,
                purpose,
                secretHash,
                actionDigest,
                scope,
                attemptCount,
                expiresAt,
                resendAvailableAt,
                consumedAt,
                invalidatedAt,
                createdAt,
                updatedAt,
            )
    }
}
