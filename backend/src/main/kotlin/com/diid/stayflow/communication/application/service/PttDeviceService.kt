package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.AcknowledgePttWakeCommand
import com.diid.stayflow.communication.application.command.RegisterPttDeviceCommand
import com.diid.stayflow.communication.application.command.RevokePttDeviceCommand
import com.diid.stayflow.communication.application.port.inbound.AcknowledgePttWakeUseCase
import com.diid.stayflow.communication.application.port.inbound.RegisterPttDeviceUseCase
import com.diid.stayflow.communication.application.port.inbound.RevokePttDeviceUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaff
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.PttPushTransport
import com.diid.stayflow.communication.application.result.PttDeviceResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.PttDevice
import com.diid.stayflow.communication.domain.port.outbound.PttDeviceRepository
import java.time.Clock

class PttDeviceService(
    private val access: VoiceAccessService,
    private val devices: PttDeviceRepository,
    private val staff: CommunicationStaff,
    private val transport: PttPushTransport,
    private val work: CommunicationUnitOfWork,
    private val clock: Clock,
) : RegisterPttDeviceUseCase,
    RevokePttDeviceUseCase,
    AcknowledgePttWakeUseCase {
    override fun execute(command: RegisterPttDeviceCommand): PttDeviceResult =
        work.execute {
            val channel = access.channel(command.actor, command.accommodationId, command.channelId)
            communicationRequire(
                channel.voiceOpen,
                CommunicationFailureKind.CONFLICT,
                "Voice channel is closed",
            )
            communicationRequire(
                transport.available(),
                CommunicationFailureKind.UNAVAILABLE,
                "Apple PTT is not configured",
            )
            val now = clock.instant()
            val shift = staff.read(command.actor.id, command.accommodationId)
            communicationRequire(
                shift != null &&
                    shift.endedAt == null &&
                    shift.startedAt <= now &&
                    shift.expectedEndAt > now,
                CommunicationFailureKind.FORBIDDEN,
                "An active staff work shift is required",
            )
            val expiry = shift!!.expectedEndAt
            devices.save(
                PttDevice(
                    command.accommodationId,
                    command.channelId,
                    command.actor.id,
                    command.deviceId,
                    command.channelUuid,
                    command.token,
                    expiry,
                    true,
                    now,
                ),
            )
            PttDeviceResult(command.channelUuid, expiry)
        }

    override fun execute(command: RevokePttDeviceCommand) {
        work.execute {
            access.channel(command.actor, command.accommodationId, command.channelId)
            devices.revoke(
                command.accommodationId,
                command.actor.id,
                command.deviceId,
                clock.instant(),
            )
        }
    }

    override fun execute(command: AcknowledgePttWakeCommand) {
        work.execute {
            access.channel(command.actor, command.accommodationId, command.channelId)
            communicationRequire(
                runCatching { java.util.UUID.fromString(command.wakeId) }.isSuccess,
                CommunicationFailureKind.INVALID_INPUT,
                "Invalid PTT wake identifier",
            )
            devices.acknowledge(
                command.accommodationId,
                command.channelId,
                command.actor.id,
                command.deviceId,
                command.wakeId,
                clock.instant(),
            )
        }
    }
}
