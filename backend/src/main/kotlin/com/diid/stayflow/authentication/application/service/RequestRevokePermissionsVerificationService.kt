package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRevokePermissionsVerificationUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork

class RequestRevokePermissionsVerificationService(
    private val work: IdentityUnitOfWork,
    private val session: RevokePermissionsVerificationSession,
    private val request: RequestActionVerificationUseCase,
) : RequestRevokePermissionsVerificationUseCase {
    override fun execute(command: RequestActionVerificationCommand) =
        work.execute {
            val active = session.requireCurrent(actionActor(command.actorType, command.actorId, command.actorAccommodationId))
            request.execute(command.copy(actionMaterial = session.material(active, command.actionMaterial)))
        }
}
