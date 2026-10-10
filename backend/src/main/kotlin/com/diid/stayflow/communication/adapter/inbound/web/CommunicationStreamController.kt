package com.diid.stayflow.communication.adapter.inbound.web

import com.diid.stayflow.communication.application.command.SubscribeCommunicationStreamCommand
import com.diid.stayflow.communication.application.port.inbound.SubscribeCommunicationStreamUseCase
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.CommunicationOperationFailureKind
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

@RestController
@RequestMapping("/api/communication/accommodations/{accommodationId}/channels/{channelId}/stream")
class CommunicationStreamController(
    private val subscribe: SubscribeCommunicationStreamUseCase,
) {
    @GetMapping(produces = [MediaType.TEXT_EVENT_STREAM_VALUE])
    fun stream(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @RequestHeader("Authorization") authorization: String,
    ): ResponseEntity<SseEmitter> {
        val token =
            authorization.takeIf { it.startsWith("Bearer ") }?.substring(7)
                ?: throw CommunicationOperationException(
                    "COMMUNICATION_UNAUTHENTICATED",
                    CommunicationOperationFailureKind.UNAUTHENTICATED,
                    "Bearer authentication is required",
                )
        val sink = CommunicationSseSink()
        subscribe.execute(SubscribeCommunicationStreamCommand(accommodationId, channelId, token), sink)
        return sink.stream()
    }
}
