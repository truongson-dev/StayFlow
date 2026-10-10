package com.diid.stayflow.communication.domain.model

/**
 * Why a voice session closed. A client reports [LEFT] for a normal leave or the step of a join that failed; the
 * server records its own closures. Only enumerated codes are stored, never free text, so no user data is kept.
 */
enum class VoiceEndReason(
    val reportedByClient: Boolean,
) {
    LEFT(true),
    MICROPHONE_DENIED(true),
    BACKGROUND_ACCESS_DENIED(true),
    APP_INACTIVE(true),
    SERVICE_UNAVAILABLE(true),
    AUDIO_SESSION_FAILED(true),
    CONNECT_FAILED(true),
    CONNECT_TIMEOUT(true),
    LEASE_INVALID(true),
    CLIENT_ERROR(true),
    LEASE_EXPIRED(false),
    ACCESS_REVOKED(false),
    VOICE_CLOSED(false),
    ;

    companion object {
        /** The reason a client reports for its own leave; no code is a normal leave, an unknown or server-only code is null. */
        fun reportedBy(code: String?): VoiceEndReason? =
            when (code) {
                null -> LEFT
                else -> entries.firstOrNull { it.reportedByClient && it.name == code }
            }
    }
}
