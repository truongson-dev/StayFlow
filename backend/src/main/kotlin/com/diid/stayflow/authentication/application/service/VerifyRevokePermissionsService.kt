package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRevokePermissionsUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.result.ActionVerificationResult
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Clock

class VerifyRevokePermissionsService(
    private val work: IdentityUnitOfWork,
    private val session: RevokePermissionsVerificationSession,
    private val sessions: RefreshSessionRepository,
    private val consume: ConsumeActionVerificationUseCase,
    private val clock: Clock,
) : VerifyRevokePermissionsUseCase {
    override fun execute(command: ConsumeActionVerificationCommand): ActionVerificationResult =
        work.execute {
            val active = session.requireCurrent(actionActor(command.actorType, command.actorId, command.actorAccommodationId))
            if (command.challengeId.isEmpty() && command.code.isEmpty()) {
                ActionVerificationResult(active.revokePermissionsVerifiedAt != null)
            } else {
                val outcome = consume.execute(command.copy(actionMaterial = session.material(active, command.actionMaterial)))
                if (outcome.accepted) sessions.save(active.withRevokePermissionsVerification(clock.instant(), clock.instant()))
                outcome
            }
        }
}
