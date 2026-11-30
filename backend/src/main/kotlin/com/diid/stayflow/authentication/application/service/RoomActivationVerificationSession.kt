package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Clock

/** Room reactivation verifies once per login; its stamp is independent from permission revocation. */
class RoomActivationVerificationSession(
    current: CurrentIdentity,
    accounts: AccountRepository,
    sessions: RefreshSessionRepository,
    clock: Clock,
) : VerifiedActionSession(current, accounts, sessions, clock, "room-activation-session-v1")
