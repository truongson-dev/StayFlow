package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.SignalVoiceTransmissionCommand
import com.diid.stayflow.communication.application.command.VoiceSessionCommand
import com.diid.stayflow.communication.application.port.inbound.SignalVoiceTransmissionUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.PttPushTransport
import com.diid.stayflow.communication.application.port.outbound.VoiceWakeCounter
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.port.outbound.PttDeviceRepository
import java.time.Clock
import java.time.Duration
import java.util.UUID

class SignalVoiceTransmissionService(
    private val voice: VoiceAccessService,
    private val access: ChannelAccessService,
    private val devices: PttDeviceRepository,
    private val profiles: CommunicationProfiles,
    private val transport: PttPushTransport,
    private val work: CommunicationUnitOfWork,
    private val clock: Clock,
    private val wakeCounter: VoiceWakeCounter = VoiceWakeCounter.NONE,
) : SignalVoiceTransmissionUseCase {
    override fun execute(command: SignalVoiceTransmissionCommand) {
        val targets =
            work.execute {
                val session =
                    voice.own(
                        VoiceSessionCommand(
                            command.actor,
                            command.accommodationId,
                            command.channelId,
                            command.sessionId,
                        ),
                    )
                communicationRequire(
                    !session.expired(clock.instant(), Duration.ofSeconds(60)),
                    CommunicationFailureKind.CONFLICT,
                    "Voice session lease expired",
                )
                if (!command.transmitting || !transport.available()) return@execute emptyList()
                val channel = voice.channel(command.actor, command.accommodationId, command.channelId)
                devices.active(command.accommodationId, command.channelId, clock.instant()).filter { device ->
                    device.staffId != command.actor.id &&
                        runCatching {
                            access.requireVoice(
                                CommunicationActor(
                                    CommunicationActorKind.STAFF,
                                    device.staffId,
                                    device.accommodationId,
                                ),
                                channel,
                            )
                        }.isSuccess
                }
            }
        if (targets.isEmpty()) return
        val name =
            (
                if (command.actor.kind ==
                    "OWNER"
                ) {
                    profiles.readOwner(command.actor.id)
                } else {
                    profiles.read(command.accommodationId, command.actor.id)
                }
            )?.name
                ?: "StayFlow"
        // Provider network operations run outside the DB transaction. The adapter
        // enforces its own bounded request timeout; failures cannot authorize media.
        val wakeId = UUID.randomUUID().toString()
        val results = transport.send(targets, name, command.sessionId, wakeId)
        for (device in targets) {
            val result = results[device.deliveryId]
            wakeCounter.sent(result?.accepted == true)
            if (result?.permanentFailure == true) {
                work.execute {
                    devices.revoke(
                        device.accommodationId,
                        device.staffId,
                        device.deviceId,
                        clock.instant(),
                    )
                }
            }
        }
        val awaiting =
            targets
                .filter { results[it.deliveryId]?.accepted == true }
                .map { it.deliveryId }
                .toSet()
        val deadline =
            System.nanoTime() +
                java.util.concurrent.TimeUnit.MILLISECONDS
                    .toNanos(2000)
        while (awaiting.isNotEmpty() && System.nanoTime() < deadline) {
            if (
                work
                    .execute { devices.ready(command.accommodationId, command.channelId, wakeId) }
                    .containsAll(awaiting)
            ) {
                break
            }
            Thread.sleep(25)
        }
    }
}
