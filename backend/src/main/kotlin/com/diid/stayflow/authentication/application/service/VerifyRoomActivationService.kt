package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRoomActivationUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.result.ActionVerificationResult
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Clock

/** Empty proof asks whether this login already verified; a proof consumes the OTP and stamps the session. */
class VerifyRoomActivationService(
    private val work: IdentityUnitOfWork,
    private val session: RoomActivationVerificationSession,
    private val sessions: RefreshSessionRepository,
    private val consume: ConsumeActionVerificationUseCase,
    private val clock: Clock,
) : VerifyRoomActivationUseCase {
    override fun execute(command: ConsumeActionVerificationCommand): ActionVerificationResult =
        work.execute {
            val active = session.requireCurrent(actionActor(command.actorType, command.actorId, command.actorAccommodationId))
            if (command.challengeId.isEmpty() && command.code.isEmpty()) {
                ActionVerificationResult(active.roomActivationVerifiedAt != null)
            } else {
                val outcome = consume.execute(command.copy(actionMaterial = session.material(active, command.actionMaterial)))
                if (outcome.accepted) sessions.save(active.withRoomActivationVerification(clock.instant(), clock.instant()))
                outcome
            }
        }
}
