package com.diid.stayflow.support.adapter.inbound.web

import com.diid.stayflow.support.adapter.inbound.web.mapper.SupportAttachmentWebMapper
import com.diid.stayflow.support.application.command.SupportUploadFile
import com.diid.stayflow.support.application.command.UploadSupportAttachmentsCommand
import com.diid.stayflow.support.application.port.inbound.DownloadSupportAttachmentUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportAttachmentsUseCase
import com.diid.stayflow.support.application.port.inbound.UploadSupportAttachmentsUseCase
import com.diid.stayflow.support.application.query.DownloadSupportAttachmentQuery
import com.diid.stayflow.support.application.query.ListSupportAttachmentsQuery
import org.springframework.core.io.InputStreamResource
import org.springframework.http.CacheControl
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import java.io.InputStream

/** Serves hotel tickets under their accommodation and Agency tickets, which have none, under agency-tickets. */
@RestController
@RequestMapping(
    "/api/support/accommodations/{accommodationId}/tickets/{ticketId}/attachments",
    "/api/support/agency-tickets/{ticketId}/attachments",
)
class SupportAttachmentController(
    private val upload: UploadSupportAttachmentsUseCase,
    private val list: ListSupportAttachmentsUseCase,
    private val download: DownloadSupportAttachmentUseCase,
    private val mapper: SupportAttachmentWebMapper,
) {
    @PostMapping(consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    @ResponseStatus(HttpStatus.CREATED)
    fun upload(
        @PathVariable(required = false) accommodationId: String?,
        @PathVariable ticketId: String,
        @RequestParam(required = false) messageId: String?,
        @RequestPart files: List<MultipartFile>,
    ): List<com.diid.stayflow.support.adapter.inbound.web.response.SupportAttachmentResponse> {
        val streams = mutableListOf<InputStream>()
        try {
            val parts =
                files.map { file ->
                    val stream = file.inputStream.also(streams::add)
                    SupportUploadFile(file.originalFilename.orEmpty(), file.contentType.orEmpty(), stream)
                }
            return upload.execute(UploadSupportAttachmentsCommand(accommodationId, ticketId, messageId, parts)).map(mapper::attachment)
        } finally {
            streams.forEach { it.close() }
        }
    }

    @GetMapping
    fun list(
        @PathVariable(required = false) accommodationId: String?,
        @PathVariable ticketId: String,
        @RequestParam(required = false) messageId: String?,
    ) = list.execute(ListSupportAttachmentsQuery(accommodationId, ticketId, messageId)).map(mapper::attachment)

    @GetMapping("/{attachmentId}/content")
    fun download(
        @PathVariable(required = false) accommodationId: String?,
        @PathVariable ticketId: String,
        @PathVariable attachmentId: String,
    ): ResponseEntity<InputStreamResource> {
        val file = download.execute(DownloadSupportAttachmentQuery(accommodationId, ticketId, attachmentId))
        val a = file.attachment
        val disposition = if (a.contentType.startsWith("image/")) ContentDisposition.inline() else ContentDisposition.attachment()
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .contentType(MediaType.parseMediaType(a.contentType))
            .contentLength(a.sizeBytes)
            .header("X-Content-Type-Options", "nosniff")
            .header(HttpHeaders.CONTENT_DISPOSITION, disposition.filename(a.originalFilename, Charsets.UTF_8).build().toString())
            .body(InputStreamResource(file.input))
    }
}
