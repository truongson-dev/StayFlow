package com.diid.stayflow.communication.adapter.inbound.web
import com.diid.stayflow.communication.adapter.inbound.web.mapper.RuntimeWebMapper
import com.diid.stayflow.communication.adapter.inbound.web.response.VoiceJoinResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.VoiceParticipantsResponse
import com.diid.stayflow.communication.application.command.LeaveVoiceSessionCommand
import com.diid.stayflow.communication.application.command.VoiceChannelCommand
import com.diid.stayflow.communication.application.command.VoiceSessionCommand
import com.diid.stayflow.communication.application.port.inbound.CloseVoiceChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.HeartbeatVoiceSessionUseCase
import com.diid.stayflow.communication.application.port.inbound.JoinVoiceChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.LeaveVoiceSessionUseCase
import com.diid.stayflow.communication.application.port.inbound.OpenVoiceChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadVoiceHistoryUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadVoiceParticipantsUseCase
import com.diid.stayflow.communication.application.port.inbound.ReceiveVoiceWebhookUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.query.VoiceHistoryQuery
import com.diid.stayflow.communication.application.query.VoiceParticipantsQuery
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/communication/accommodations/{accommodationId}/channels/{channelId}/voice")
class VoiceController(
    private val identities: CommunicationIdentity,
    private val open: OpenVoiceChannelUseCase,
    private val close: CloseVoiceChannelUseCase,
    private val join: JoinVoiceChannelUseCase,
    private val leave: LeaveVoiceSessionUseCase,
    private val heartbeat: HeartbeatVoiceSessionUseCase,
    private val history: ReadVoiceHistoryUseCase,
    private val mapper: RuntimeWebMapper,
    private val participants: ReadVoiceParticipantsUseCase,
) {
    @PostMapping("/open")
    fun open(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ) {
        open.execute(VoiceChannelCommand(identities.current(), accommodationId, channelId))
    }

    @PostMapping("/close")
    fun close(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ) {
        close.execute(VoiceChannelCommand(identities.current(), accommodationId, channelId))
    }

    @PostMapping("/sessions")
    fun join(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ): ResponseEntity<VoiceJoinResponse> =
        ResponseEntity
            .ok()
            .cacheControl(
                CacheControl.noStore(),
            ).body(mapper.join(join.execute(VoiceChannelCommand(identities.current(), accommodationId, channelId))))

    @PostMapping("/sessions/{sessionId}/leave")
    fun leave(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @PathVariable sessionId: String,
        @RequestParam(required = false) reason: String?,
    ) = mapper.session(
        leave.execute(LeaveVoiceSessionCommand(VoiceSessionCommand(identities.current(), accommodationId, channelId, sessionId), reason)),
    )

    @PostMapping("/sessions/{sessionId}/heartbeat")
    fun heartbeat(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @PathVariable sessionId: String,
    ) = mapper.session(heartbeat.execute(VoiceSessionCommand(identities.current(), accommodationId, channelId, sessionId)))

    @GetMapping("/participants")
    fun participants(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ): ResponseEntity<VoiceParticipantsResponse> =
        ResponseEntity
            .ok()
            .cacheControl(
                CacheControl.noStore(),
            ).body(mapper.participants(participants.execute(VoiceParticipantsQuery(identities.current(), accommodationId, channelId))))

    @GetMapping("/sessions")
    fun history(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @RequestParam(required = false) before: String?,
        @RequestParam(defaultValue = "50") limit: Int,
    ) = history.execute(VoiceHistoryQuery(identities.current(), accommodationId, channelId, before, limit)).map(mapper::session)
}

@RestController
class LiveKitWebhookController(
    private val webhook: ReceiveVoiceWebhookUseCase,
) {
    @PostMapping("/api/communication/livekit/webhook")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun receive(
        @RequestBody body: ByteArray,
        @RequestHeader("Authorization", required = false) authorization: String?,
    ) {
        webhook.execute(
            body,
            authorization ?: "",
        )
    }
}
