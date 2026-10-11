package com.diid.stayflow.communication.adapter.inbound.web

import com.diid.stayflow.communication.application.result.MessageMediaResult
import org.springframework.core.io.AbstractResource
import org.springframework.core.io.Resource
import org.springframework.http.CacheControl
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import java.io.InputStream

internal object CommunicationMediaResponse {
    /** Spring answers a `Range` request with 206 for a re-readable resource; the iOS video player needs it. */
    fun of(result: MessageMediaResult): ResponseEntity<Resource> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .header("X-Content-Type-Options", "nosniff")
            .header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition
                    .attachment()
                    .filename(result.originalFilename ?: "attachment", Charsets.UTF_8)
                    .build()
                    .toString(),
            ).contentType(
                MediaType.parseMediaType(result.mediaType),
            ).body(MessageMediaResource(result))
}

/** Its length comes from the attachment; Spring sets the length of the whole file or of the range it serves. */
private class MessageMediaResource(
    private val result: MessageMediaResult,
) : AbstractResource() {
    override fun getDescription() = "message media"

    override fun getInputStream(): InputStream = result.content()

    override fun contentLength() = result.sizeBytes

    override fun exists() = true
}
