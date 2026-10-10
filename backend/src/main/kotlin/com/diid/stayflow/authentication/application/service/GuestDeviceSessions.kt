package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.GuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.port.outbound.GuestDeviceSessionRevocations
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.query.ReadActiveGuestDeviceSessionQuery
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.GuestAccess
import com.diid.stayflow.authentication.domain.model.GuestAccessGrant
import com.diid.stayflow.authentication.domain.port.outbound.GuestAccessRepository
import com.diid.stayflow.authentication.domain.port.outbound.GuestDeviceSessionRepository
import java.time.Clock

/** Shared current-stay checks preserve the original QR admission and expiry semantics. */
class GuestDeviceSessions(
    private val sessions: GuestDeviceSessionRepository,
    private val guests: GuestAccessRepository,
    private val digester: SecretDigester,
    private val clock: Clock,
    private val revocations: GuestDeviceSessionRevocations,
) {
    fun hash(token: String) = digester.digest("guest-device:$token")

    fun validToken(token: String?) = token?.takeIf { it.length in 32..128 && it.all { c -> c.isLetterOrDigit() || c == '-' || c == '_' } }

    fun guest(grant: GuestAccessGrant): GuestAccess {
        val now = clock.instant()
        val guest =
            guests.find(grant.reservationId, grant.expectedAccommodationId)
                ?: throw IdentityAuthenticationException(
                    if (grant.expiresAt.isAfter(now)) "AUTHENTICATION_FAILED" else IdentityAuthenticationException.STAY_ENDED,
                )
        return guest.requireIssuedSinceAdmission(grant.issuedAt).requireActive(now, grant.expiresAt)
    }

    fun authenticate(command: GuestDeviceSessionCommand) =
        (validToken(command.deviceToken)?.let { sessions.findByHash(hash(it)) } ?: throw IdentityAuthenticationException()).let { session ->
            session.requireUsable(command.origin, clock.instant())
            guest(
                GuestAccessGrant(session.reservationId, session.tokenExpiresAt, session.accommodationId, session.tokenIssuedAt),
            ).toIdentityResult().copy(sessionId = session.id)
        }

    fun active(query: ReadActiveGuestDeviceSessionQuery): Boolean {
        val session = sessions.findById(query.sessionId) ?: return false
        if (session.accommodationId != query.accommodationId || session.reservationId != query.reservationId) return false
        return try {
            session.requireUsable(session.origin, clock.instant())
            guest(GuestAccessGrant(session.reservationId, session.tokenExpiresAt, session.accommodationId, session.tokenIssuedAt))
            true
        } catch (_: IdentityAuthenticationException) {
            false
        }
    }

    fun revoke(command: GuestDeviceSessionCommand) {
        val token = validToken(command.deviceToken) ?: return
        val session = sessions.findByHash(hash(token), lock = true) ?: return
        if (session.origin == command.origin && session.revokedAt == null) {
            sessions.revoke(session.id, clock.instant())
            revocations.revoke(session.id)
        }
    }
}
