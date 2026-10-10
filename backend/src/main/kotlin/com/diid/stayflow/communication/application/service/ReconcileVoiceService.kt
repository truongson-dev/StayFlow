package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.inbound.ReconcileVoiceUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.RuntimeTelemetry
import com.diid.stayflow.communication.application.port.outbound.VoiceMedia
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.VoiceEndReason
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import java.time.Clock
import java.time.Duration
import java.time.Instant

/** Rechecks authority even after token expiry: self-hosted LiveKit refreshes client tokens. */
class ReconcileVoiceService(
    private val sessions: VoiceSessionRepository,
    private val channels: ChannelRepository,
    private val access: ChannelAccessService,
    private val media: VoiceMedia,
    private val work: CommunicationUnitOfWork,
    private val clock: Clock,
    private val telemetry: RuntimeTelemetry,
    private val lease: Duration = Duration.ofSeconds(60),
) : ReconcileVoiceUseCase {
    private var cursor: String? = null

    override fun execute() {
        var channelIds = work.execute { sessions.channelIds(cursor, 100) }
        if (channelIds.isEmpty()) {
            cursor = null
            channelIds = work.execute { sessions.channelIds(null, 100) }
        }
        for (channelId in channelIds) {
            try {
                reconcile(channelId)
            } catch (failure: Exception) {
                telemetry.failed("VOICE_RECONCILE", channelId, failure.javaClass.simpleName)
            }
            cursor = channelId
        }
    }

    /** Why [session] may no longer stay in the room, or null while it is still entitled to. */
    private fun denial(
        session: VoiceSession,
        channel: Channel?,
        channelId: String,
        now: Instant,
    ): VoiceEndReason? =
        when {
            channel == null || session.channelId != channelId || !channel.active || !channel.voiceOpen -> VoiceEndReason.VOICE_CLOSED
            session.expired(now, lease) -> VoiceEndReason.LEASE_EXPIRED
            runCatching { access.requireVoice(session.actor, channel) }.isFailure -> VoiceEndReason.ACCESS_REVOKED
            else -> null
        }

    fun reconcile(channelId: String) {
        val present = media.participants(channelId)
        val revoked =
            work.execute {
                val channel = channels.find(channelId, true)
                val now = clock.instant()
                val candidates =
                    (sessions.activeInChannel(channelId) + present.mapNotNull(sessions::find))
                        .distinctBy { it.id }
                val identities = mutableSetOf<String>()
                for (session in candidates) {
                    val reason = denial(session, channel, channelId, now)
                    if (reason != null) {
                        if (session.channelId == channelId) sessions.save(session.close(now, reason))
                        identities.add(session.providerIdentity)
                    }
                }
                present.filterTo(identities) { identity -> candidates.none { it.providerIdentity == identity } }
                identities
            }
        for (identity in revoked) {
            media.remove(channelId, identity)
            work.execute {
                sessions
                    .find(identity)
                    ?.takeIf { it.channelId == channelId && it.leftAt != null }
                    ?.let { sessions.save(it.providerRemoved(clock.instant())) }
            }
        }
    }
}
