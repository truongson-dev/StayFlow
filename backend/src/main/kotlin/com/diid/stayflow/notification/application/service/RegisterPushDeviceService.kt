package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.RegisterPushDeviceCommand
import com.diid.stayflow.notification.application.port.inbound.RegisterPushDeviceUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.result.PushDeviceResult
import com.diid.stayflow.notification.domain.model.PushDevice
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import java.time.Clock
import java.util.UUID

class RegisterPushDeviceService(
    private val repositories: PushRepositories,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val boundary: NotificationBoundary,
    private val clock: Clock,
) : RegisterPushDeviceUseCase {
    override fun execute(command: RegisterPushDeviceCommand) =
        boundary.execute {
            work.execute {
                val recipient = access.require(command.actor, command.accommodationId)
                val repository = repositories.of(recipient.audience)
                val now = clock.instant()
                val device =
                    repository.register(
                        PushDevice.register(
                            UUID.randomUUID().toString(),
                            command.accommodationId,
                            recipient.id,
                            command.deviceId,
                            command.token,
                            now,
                            command.language ?: PushDevice.DEFAULT_LANGUAGE,
                        ),
                        keepLanguage = command.language == null,
                    )
                PushDeviceResult(device.id, device.deviceId, device.active, device.language)
            }
        }
}
