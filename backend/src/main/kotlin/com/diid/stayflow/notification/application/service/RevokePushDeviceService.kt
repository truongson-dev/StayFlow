package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.RevokePushDeviceCommand
import com.diid.stayflow.notification.application.port.inbound.RevokePushDeviceUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import java.time.Clock

class RevokePushDeviceService(
    private val repositories: PushRepositories,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val boundary: NotificationBoundary,
    private val clock: Clock,
) : RevokePushDeviceUseCase {
    override fun execute(command: RevokePushDeviceCommand) =
        boundary.execute {
            work.execute {
                val recipient = access.requireWithoutPlan(command.actor, command.accommodationId)
                val repository = repositories.of(recipient.audience)
                repository.revoke(recipient.id, command.accommodationId, command.deviceId, clock.instant())
            }
        }
}
