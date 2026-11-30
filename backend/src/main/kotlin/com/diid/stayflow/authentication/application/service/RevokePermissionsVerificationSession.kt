package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Clock

/** Material prefix is fixed so challenges issued before the shared base class existed still verify. */
class RevokePermissionsVerificationSession(
    current: CurrentIdentity,
    accounts: AccountRepository,
    sessions: RefreshSessionRepository,
    clock: Clock,
) : VerifiedActionSession(current, accounts, sessions, clock, "revoke-session-v1")
