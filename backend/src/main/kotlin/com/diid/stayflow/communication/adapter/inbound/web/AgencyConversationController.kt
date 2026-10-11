package com.diid.stayflow.communication.adapter.inbound.web

import com.diid.stayflow.communication.adapter.inbound.web.mapper.AgencyConversationWebMapper
import com.diid.stayflow.communication.adapter.inbound.web.request.EditAgencyMessageRequest
import com.diid.stayflow.communication.adapter.inbound.web.request.ReadAgencyMessageRequest
import com.diid.stayflow.communication.adapter.inbound.web.request.SendAgencyMessageRequest
import com.diid.stayflow.communication.application.command.EditAgencyMessageCommand
import com.diid.stayflow.communication.application.command.MessageUpload
import com.diid.stayflow.communication.application.command.SendAgencyMessageCommand
import com.diid.stayflow.communication.application.port.inbound.AgencyConversationUseCase
import com.diid.stayflow.communication.application.port.inbound.SubscribeAgencyConversationUseCase
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.CommunicationOperationFailureKind.UNAUTHENTICATED
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

/** Current Agency only: organization IDs are never accepted from the client. */
@RestController
@RequestMapping("/api/communication/agency")
class AgencyConversationController(
    private val conversation: AgencyConversationUseCase,
    private val subscribe: SubscribeAgencyConversationUseCase,
) {
    @GetMapping("/stream", produces = [MediaType.TEXT_EVENT_STREAM_VALUE])
    fun stream(
        @RequestHeader("Authorization") authorization: String,
    ): ResponseEntity<SseEmitter> {
        val token =
            authorization.takeIf { it.startsWith("Bearer ") }?.substring(7)
                ?: throw CommunicationOperationException(
                    "COMMUNICATION_UNAUTHENTICATED",
                    UNAUTHENTICATED,
                    "Bearer authentication is required",
                )
        val sink = CommunicationSseSink()
        subscribe.execute(token, sink)
        return sink.stream()
    }

    @GetMapping fun read(
        @RequestParam(required = false) beforeId: String?,
        @RequestParam(defaultValue = "50") limit: Int,
    ) = AgencyConversationWebMapper.response(conversation.read(beforeId, limit))

    @PostMapping("/messages", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun send(
        @RequestBody request: SendAgencyMessageRequest,
    ) = AgencyConversationWebMapper.response(
        conversation.send(SendAgencyMessageCommand(request.clientMessageId, request.body, request.mentionedMembershipIds)),
    )

    @PostMapping("/messages", consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    fun sendMedia(
        @RequestPart("message") request: SendAgencyMessageRequest,
        @RequestPart("files") files: List<MultipartFile>,
    ) = AgencyConversationWebMapper.response(
        conversation.send(
            SendAgencyMessageCommand(
                request.clientMessageId,
                request.body,
                request.mentionedMembershipIds,
                files.map { MessageUpload(it.bytes, it.contentType, it.originalFilename) },
            ),
        ),
    )

    @PatchMapping("/messages/{messageId}")
    fun edit(
        @PathVariable messageId: String,
        @RequestBody request: EditAgencyMessageRequest,
    ) = AgencyConversationWebMapper.response(
        conversation.edit(EditAgencyMessageCommand(messageId, request.body, request.expectedUpdatedAt)),
    )

    @PostMapping("/read")
    fun markRead(
        @RequestBody request: ReadAgencyMessageRequest,
    ) = conversation.markRead(request.messageId)

    @GetMapping("/messages/{messageId}/attachments/{attachmentId}")
    fun media(
        @PathVariable messageId: String,
        @PathVariable attachmentId: String,
    ) = CommunicationMediaResponse.of(conversation.media(messageId, attachmentId))
}
