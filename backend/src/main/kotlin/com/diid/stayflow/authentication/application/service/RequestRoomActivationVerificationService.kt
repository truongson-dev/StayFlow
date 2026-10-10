package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRoomActivationVerificationUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork

class RequestRoomActivationVerificationService(
    private val work: IdentityUnitOfWork,
    private val session: RoomActivationVerificationSession,
    private val request: RequestActionVerificationUseCase,
) : RequestRoomActivationVerificationUseCase {
    override fun execute(command: RequestActionVerificationCommand) =
        work.execute {
            val active = session.requireCurrent(actionActor(command.actorType, command.actorId, command.actorAccommodationId))
            request.execute(command.copy(actionMaterial = session.material(active, command.actionMaterial)))
        }
}
