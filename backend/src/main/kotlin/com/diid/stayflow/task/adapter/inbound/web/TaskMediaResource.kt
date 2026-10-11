package com.diid.stayflow.task.adapter.inbound.web

import com.diid.stayflow.task.application.result.TaskMediaResult
import org.springframework.core.io.AbstractResource
import java.io.InputStream

/**
 * Spring answers a `Range` request with 206 for a re-readable resource; the iOS video player needs it. Its length
 * comes from the attachment, and Spring sets the length of the whole file or of the range it serves.
 */
internal class TaskMediaResource(
    private val media: TaskMediaResult,
) : AbstractResource() {
    override fun getDescription() = "task media"

    override fun getInputStream(): InputStream = media.content()

    override fun contentLength() = media.attachment.sizeBytes

    override fun exists() = true
}
