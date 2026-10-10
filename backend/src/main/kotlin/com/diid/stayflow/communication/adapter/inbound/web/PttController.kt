package com.diid.stayflow.communication.adapter.inbound.web

import com.diid.stayflow.communication.adapter.inbound.web.mapper.RuntimeWebMapper
import com.diid.stayflow.communication.adapter.inbound.web.request.PttRegistrationRequest
import com.diid.stayflow.communication.application.command.AcknowledgePttWakeCommand
import com.diid.stayflow.communication.application.command.RegisterPttDeviceCommand
import com.diid.stayflow.communication.application.command.RevokePttDeviceCommand
import com.diid.stayflow.communication.application.command.SignalVoiceTransmissionCommand
import com.diid.stayflow.communication.application.port.inbound.AcknowledgePttWakeUseCase
import com.diid.stayflow.communication.application.port.inbound.RegisterPttDeviceUseCase
import com.diid.stayflow.communication.application.port.inbound.RevokePttDeviceUseCase
import com.diid.stayflow.communication.application.port.inbound.SignalVoiceTransmissionUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/communication/accommodations/{accommodationId}/channels/{channelId}/voice")
class PttController(
    private val identities: CommunicationIdentity,
    private val register: RegisterPttDeviceUseCase,
    private val revoke: RevokePttDeviceUseCase,
    private val signal: SignalVoiceTransmissionUseCase,
    private val acknowledge: AcknowledgePttWakeUseCase,
    private val mapper: RuntimeWebMapper,
) {
    @PutMapping("/ptt/devices/{deviceId}")
    fun register(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @PathVariable deviceId: String,
        @RequestBody input: PttRegistrationRequest,
    ) = mapper.pttDevice(
        register.execute(
            RegisterPttDeviceCommand(
                identities.current(),
                accommodationId,
                channelId,
                deviceId,
                input.channelUuid,
                input.token,
            ),
        ),
    )

    @DeleteMapping("/ptt/devices/{deviceId}")
    fun revoke(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @PathVariable deviceId: String,
    ) = revoke.execute(
        RevokePttDeviceCommand(identities.current(), accommodationId, channelId, deviceId),
    )

    @PostMapping("/ptt/devices/{deviceId}/ready")
    fun ready(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @PathVariable deviceId: String,
        @RequestParam wakeId: String,
    ) = acknowledge.execute(
        AcknowledgePttWakeCommand(
            identities.current(),
            accommodationId,
            channelId,
            deviceId,
            wakeId,
        ),
    )

    @PostMapping("/sessions/{sessionId}/transmission")
    fun signal(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @PathVariable sessionId: String,
        @RequestParam transmitting: Boolean,
    ) = signal.execute(
        SignalVoiceTransmissionCommand(
            identities.current(),
            accommodationId,
            channelId,
            sessionId,
            transmitting,
        ),
    )
}
