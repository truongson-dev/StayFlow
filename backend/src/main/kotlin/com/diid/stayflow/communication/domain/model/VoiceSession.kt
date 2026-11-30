package com.diid.stayflow.communication.domain.model

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import java.time.Duration
import java.time.Instant

class VoiceSession private constructor(
    val id: String,
    val accommodationId: String,
    val channelId: String,
    val staffId: String?,
    val joinedAt: Instant,
    val leftAt: Instant?,
    val lastSeenAt: Instant,
    val providerIdentity: String,
    val tokenExpiresAt: Instant,
    val removedAt: Instant?,
    val ownerId: String? = null,
    val endReason: VoiceEndReason? = null,
) {
    val actor: CommunicationActor
        get() =
            if (ownerId != null) {
                CommunicationActor(CommunicationActorKind.OWNER, ownerId, null)
            } else {
                CommunicationActor(CommunicationActorKind.STAFF, requireNotNull(staffId), accommodationId)
            }

    init {
        communicationRequire(
            listOfNotNull(staffId, ownerId).size == 1,
            CommunicationFailureKind.INVALID_INPUT,
            "Exactly one voice participant is required",
        )
        communicationRequire(
            lastSeenAt >= joinedAt && (leftAt == null || leftAt >= joinedAt),
            CommunicationFailureKind.INVALID_INPUT,
            "Invalid voice session time",
        )
        communicationRequire(
            endReason == null || leftAt != null,
            CommunicationFailureKind.INVALID_INPUT,
            "End reason requires a closed voice session",
        )
        communicationRequire(
            removedAt == null || leftAt != null,
            CommunicationFailureKind.INVALID_INPUT,
            "Provider removal requires a closed voice session",
        )
    }

    fun heartbeat(
        now: Instant,
        lease: Duration,
    ): VoiceSession {
        communicationRequire(
            leftAt == null && now < lastSeenAt.plus(lease),
            CommunicationFailureKind.CONFLICT,
            "Voice session lease expired",
        )
        return VoiceSession(
            id,
            accommodationId,
            channelId,
            staffId,
            joinedAt,
            leftAt,
            now,
            providerIdentity,
            tokenExpiresAt,
            removedAt,
            ownerId,
            endReason,
        )
    }

    fun renewJoin(
        now: Instant,
        lease: Duration,
        tokenTtl: Duration,
    ): VoiceSession {
        val renewed = heartbeat(now, lease)
        return VoiceSession(
            id,
            accommodationId,
            channelId,
            staffId,
            joinedAt,
            renewed.leftAt,
            renewed.lastSeenAt,
            providerIdentity,
            now.plus(tokenTtl),
            removedAt,
            ownerId,
            endReason,
        )
    }

    fun close(
        now: Instant,
        reason: VoiceEndReason,
    ): VoiceSession =
        if (leftAt != null) {
            this
        } else {
            VoiceSession(
                id,
                accommodationId,
                channelId,
                staffId,
                joinedAt,
                maxOf(now, joinedAt),
                lastSeenAt,
                providerIdentity,
                tokenExpiresAt,
                removedAt,
                ownerId,
                reason,
            )
        }

    fun providerRemoved(now: Instant): VoiceSession {
        communicationRequire(leftAt != null, CommunicationFailureKind.CONFLICT, "Voice session is still active")
        return VoiceSession(
            id,
            accommodationId,
            channelId,
            staffId,
            joinedAt,
            leftAt,
            lastSeenAt,
            providerIdentity,
            tokenExpiresAt,
            now,
            ownerId,
            endReason,
        )
    }

    fun expired(
        now: Instant,
        lease: Duration,
    ): Boolean = leftAt != null || now >= lastSeenAt.plus(lease)

    override fun equals(other: Any?): Boolean =
        other is VoiceSession &&
            id == other.id && accommodationId == other.accommodationId && channelId == other.channelId &&
            staffId == other.staffId && joinedAt == other.joinedAt && leftAt == other.leftAt &&
            lastSeenAt == other.lastSeenAt && providerIdentity == other.providerIdentity &&
            tokenExpiresAt == other.tokenExpiresAt && removedAt == other.removedAt && ownerId == other.ownerId &&
            endReason == other.endReason

    override fun hashCode(): Int =
        java.util.Objects.hash(
            id,
            accommodationId,
            channelId,
            staffId,
            joinedAt,
            leftAt,
            lastSeenAt,
            providerIdentity,
            tokenExpiresAt,
            removedAt,
            ownerId,
            endReason,
        )

    companion object {
        fun join(
            id: String,
            accommodationId: String,
            channelId: String,
            staffId: String?,
            now: Instant,
            providerIdentity: String,
            tokenExpiresAt: Instant,
            ownerId: String? = null,
        ): VoiceSession =
            VoiceSession(id, accommodationId, channelId, staffId, now, null, now, providerIdentity, tokenExpiresAt, null, ownerId)

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            channelId: String,
            staffId: String?,
            joinedAt: Instant,
            leftAt: Instant?,
            lastSeenAt: Instant,
            providerIdentity: String,
            tokenExpiresAt: Instant,
            removedAt: Instant? = null,
            ownerId: String? = null,
            endReason: VoiceEndReason? = null,
        ): VoiceSession =
            VoiceSession(
                id,
                accommodationId,
                channelId,
                staffId,
                joinedAt,
                leftAt,
                lastSeenAt,
                providerIdentity,
                tokenExpiresAt,
                removedAt,
                ownerId,
                endReason,
            )
    }
}
