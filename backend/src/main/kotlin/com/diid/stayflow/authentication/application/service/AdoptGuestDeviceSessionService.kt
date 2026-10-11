package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.AdoptGuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.command.GuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.port.inbound.AdoptGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityTokens
import com.diid.stayflow.authentication.application.port.outbound.SecretGenerator
import com.diid.stayflow.authentication.application.result.GuestDeviceSessionResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.GuestAccessGrant
import com.diid.stayflow.authentication.domain.model.GuestDeviceSession
import com.diid.stayflow.authentication.domain.port.outbound.GuestDeviceSessionRepository
import java.time.Clock
import java.util.UUID

class AdoptGuestDeviceSessionService(
    private val transaction: AuthenticationTransaction,
    private val tokens: IdentityTokens,
    private val generator: SecretGenerator,
    private val repository: GuestDeviceSessionRepository,
    private val sessions: GuestDeviceSessions,
    private val clock: Clock,
) : AdoptGuestDeviceSessionUseCase {
    override fun execute(command: AdoptGuestDeviceSessionCommand) =
        transaction.execute {
            val grant = tokens.readAccess(command.accessToken) as? GuestAccessGrant ?: throw IdentityAuthenticationException()
            val guest = sessions.guest(grant)
            val secret = generator.randomToken()
            val now = clock.instant()
            val session =
                GuestDeviceSession(
                    UUID.randomUUID().toString(),
                    sessions.hash(secret),
                    guest.subject.id,
                    requireNotNull(guest.subject.accommodationId),
                    command.origin,
                    grant.issuedAt,
                    grant.expiresAt,
                    now.plus(GuestDeviceSession.LIFETIME),
                    now,
                )
            repository.insert(session)
            sessions.revoke(GuestDeviceSessionCommand(command.previousDeviceToken, command.origin))
            GuestDeviceSessionResult(guest.toIdentityResult(), secret)
        }
}
