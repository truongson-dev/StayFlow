package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityPermissions
import com.diid.stayflow.authentication.application.port.outbound.IdentityTokens
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.AccessGrant
import com.diid.stayflow.authentication.domain.model.GuestAccessGrant
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.GuestAccessRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import com.diid.stayflow.authentication.domain.service.AdminNetworkPolicy
import java.time.Clock

/**
 * Rechecks current state so account deactivation, session revocation and shortened reservations take effect immediately.
 * Returns only an application identity view, keeping hashes and domain models behind the boundary.
 * An Admin token is accepted only from the admin network, on every API and stream that reads a Bearer token.
 */
class AuthenticateAccessService(
    private val transaction: AuthenticationTransaction,
    private val accounts: AccountRepository,
    private val guests: GuestAccessRepository,
    private val sessions: RefreshSessionRepository,
    private val tokens: IdentityTokens,
    private val clock: Clock,
    private val permissions: IdentityPermissions,
    private val adminNetwork: AdminNetworkPolicy,
) : AuthenticateAccessUseCase {
    override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult =
        transaction.execute {
            when (val grant = tokens.readAccess(query.accessToken)) {
                is GuestAccessGrant -> {
                    // REQ-05: a guest still in house past the planned check-out its token carries keeps access until the
                    // checkout, so the stay decides, also past the token's expiry. A token issued before the stay's latest
                    // check-in belongs to a reversed check-in and is refused.
                    val now = clock.instant()
                    val guest =
                        guests.find(grant.reservationId, grant.expectedAccommodationId)
                            ?: throw if (grant.expiresAt.isAfter(now)) {
                                IdentityAuthenticationException()
                            } else {
                                IdentityAuthenticationException(IdentityAuthenticationException.STAY_ENDED)
                            }
                    guest.requireIssuedSinceAdmission(grant.issuedAt).requireActive(now, grant.expiresAt).toIdentityResult()
                }

                is AccessGrant -> {
                    grant.requireUnexpired(clock.instant())
                    adminNetwork.require(grant.subject.type, query.viaAdminNetwork)
                    val account = accounts.find(grant.subject)?.requireActive() ?: throw IdentityAuthenticationException()
                    val session = sessions.findById(grant.sessionId) ?: throw IdentityAuthenticationException()
                    session.requireAccess(grant, clock.instant())
                    val identity = account.toIdentityResult().copy(sessionId = session.id, viaAdminNetwork = query.viaAdminNetwork)
                    if (account.subject.type == SubjectType.STAFF) {
                        val access = permissions.read(account.subject.id, requireNotNull(account.subject.accommodationId))
                        identity.copy(roleCodes = access.roleCodes, permissionCodes = access.permissionCodes)
                    } else {
                        identity
                    }
                }
            }
        }
}
