package com.diid.stayflow.communication.adapter.inbound.web

import com.diid.stayflow.communication.adapter.inbound.web.mapper.CommunicationWebMapper
import com.diid.stayflow.communication.adapter.inbound.web.request.CreateChannelRequest
import com.diid.stayflow.communication.adapter.inbound.web.request.EditMessageRequest
import com.diid.stayflow.communication.adapter.inbound.web.request.SendMessageRequest
import com.diid.stayflow.communication.adapter.inbound.web.request.UpdateChannelRequest
import com.diid.stayflow.communication.application.command.ChannelCommand
import com.diid.stayflow.communication.application.command.CreateChannelCommand
import com.diid.stayflow.communication.application.command.EditMessageCommand
import com.diid.stayflow.communication.application.command.MessageUpload
import com.diid.stayflow.communication.application.command.SendMessageCommand
import com.diid.stayflow.communication.application.command.UpdateChannelCommand
import com.diid.stayflow.communication.application.port.inbound.ArchiveChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.CreateChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.EditMessageUseCase
import com.diid.stayflow.communication.application.port.inbound.ListChannelsUseCase
import com.diid.stayflow.communication.application.port.inbound.ListMessagesUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadMessageMediaUseCase
import com.diid.stayflow.communication.application.port.inbound.SendMessageUseCase
import com.diid.stayflow.communication.application.port.inbound.UpdateChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.query.ListChannelsQuery
import com.diid.stayflow.communication.application.query.ListMessagesQuery
import com.diid.stayflow.communication.application.query.ReadMessageMediaQuery
import org.springframework.core.io.Resource
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile

@RestController
@RequestMapping("/api/communication/accommodations/{accommodationId}/channels")
class CommunicationController(
    private val identity: CommunicationIdentity,
    private val create: CreateChannelUseCase,
    private val update: UpdateChannelUseCase,
    private val archive: ArchiveChannelUseCase,
    private val read: ReadChannelUseCase,
    private val list: ListChannelsUseCase,
    private val send: SendMessageUseCase,
    private val edit: EditMessageUseCase,
    private val messages: ListMessagesUseCase,
    private val media: ReadMessageMediaUseCase,
    private val mapper: CommunicationWebMapper,
) {
    @PostMapping fun create(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateChannelRequest,
    ) = mapper.response(
        create.execute(CreateChannelCommand(identity.current(), accommodationId, request.name, request.description, request.sortOrder)),
    )

    @GetMapping fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) afterId: String?,
        @RequestParam(defaultValue = "50") limit: Int,
        @RequestParam(required = false) taskId: String?,
    ) = mapper.response(list.execute(ListChannelsQuery(identity.current(), accommodationId, afterId, limit, taskId)))

    @GetMapping("/{channelId}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ) = mapper.response(read.execute(ChannelCommand(identity.current(), accommodationId, channelId)))

    @PatchMapping("/{channelId}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @RequestBody request: UpdateChannelRequest,
    ) = mapper.response(
        update.execute(
            UpdateChannelCommand(identity.current(), accommodationId, channelId, request.name, request.description, request.sortOrder),
        ),
    )

    @PostMapping("/{channelId}/archive")
    fun archive(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ) = mapper.response(archive.execute(ChannelCommand(identity.current(), accommodationId, channelId)))

    @GetMapping("/{channelId}/messages")
    fun messages(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @RequestParam(required = false) afterId: String?,
        @RequestParam(defaultValue = "50") limit: Int,
    ) = messages.execute(ListMessagesQuery(identity.current(), accommodationId, channelId, afterId, limit)).map(mapper::response)

    @PostMapping("/{channelId}/messages", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun send(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @RequestBody request: SendMessageRequest,
    ) = mapper.response(
        send.execute(SendMessageCommand(identity.current(), accommodationId, channelId, request.clientMessageId, request.body)),
    )

    @PostMapping("/{channelId}/messages", consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    fun sendMedia(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @RequestPart("message") request: SendMessageRequest,
        @RequestPart("files") files: List<MultipartFile>,
    ) = mapper
        .response(
            send
                .execute(
                    SendMessageCommand(
                        identity.current(),
                        accommodationId,
                        channelId,
                        request.clientMessageId,
                        request.body,
                        files
                            .map {
                                MessageUpload(it.bytes, it.contentType, it.originalFilename)
                            },
                    ),
                ),
        )

    @PatchMapping("/{channelId}/messages/{messageId}")
    fun edit(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @PathVariable messageId: String,
        @RequestBody request: EditMessageRequest,
    ) = mapper.response(edit.execute(EditMessageCommand(identity.current(), accommodationId, channelId, messageId, request.body)))

    @GetMapping("/{channelId}/messages/{messageId}/attachments/{attachmentId}")
    fun media(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
        @PathVariable messageId: String,
        @PathVariable attachmentId: String,
    ): ResponseEntity<Resource> {
        val result = media.execute(ReadMessageMediaQuery(identity.current(), accommodationId, channelId, messageId, attachmentId))
        return CommunicationMediaResponse.of(result)
    }
}
