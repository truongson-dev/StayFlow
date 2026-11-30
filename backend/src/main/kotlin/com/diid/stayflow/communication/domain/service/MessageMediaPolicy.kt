package com.diid.stayflow.communication.domain.service

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire

object MessageMediaPolicy {
    const val MAX_ATTACHMENT_BYTES = 25L * 1024 * 1024
    const val MAX_ATTACHMENTS = 10
    private val acceptedTypes = setOf("image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime")

    fun requireCount(count: Int) {
        communicationRequire(
            count in 0..MAX_ATTACHMENTS,
            CommunicationFailureKind.INVALID_INPUT,
            "At most 10 attachments are allowed",
            "COMMUNICATION_TOO_MANY_ATTACHMENTS",
            mapOf("max" to MAX_ATTACHMENTS),
        )
    }

    fun requireUpload(
        sizeBytes: Long,
        claimedMediaType: String?,
    ) {
        requireSize(sizeBytes)
        val claimed = normalize(claimedMediaType)
        communicationRequire(
            claimed == null || claimed == "application/octet-stream" || claimed in acceptedTypes,
            CommunicationFailureKind.INVALID_INPUT,
            "Only JPEG, PNG, WebP, MP4, WebM and QuickTime media are accepted",
            "COMMUNICATION_MEDIA_UNSUPPORTED_TYPE",
        )
    }

    fun requireMedia(
        sizeBytes: Long,
        actualMediaType: String,
        claimedMediaType: String? = null,
    ) {
        requireSize(sizeBytes)
        communicationRequire(
            actualMediaType in acceptedTypes,
            CommunicationFailureKind.INVALID_INPUT,
            "Only JPEG, PNG, WebP, MP4, WebM and QuickTime media are accepted",
            "COMMUNICATION_MEDIA_UNSUPPORTED_TYPE",
        )
        val claimed = normalize(claimedMediaType)
        communicationRequire(
            claimed == null || claimed == "application/octet-stream" || claimed == actualMediaType,
            CommunicationFailureKind.INVALID_INPUT,
            "Attachment content does not match its media type",
            "COMMUNICATION_MEDIA_TYPE_MISMATCH",
        )
    }

    /** An empty file is invalid media (400); only a file over the limit is too large (413). */
    private fun requireSize(sizeBytes: Long) {
        communicationRequire(sizeBytes > 0, CommunicationFailureKind.INVALID_INPUT, "Attachment is empty", "COMMUNICATION_INVALID_MEDIA")
        communicationRequire(
            sizeBytes <= MAX_ATTACHMENT_BYTES,
            CommunicationFailureKind.PAYLOAD_TOO_LARGE,
            "Attachment must be at most 25 MiB",
            "COMMUNICATION_MEDIA_TOO_LARGE",
            mapOf("maxBytes" to MAX_ATTACHMENT_BYTES),
        )
    }

    private fun normalize(mediaType: String?) = mediaType?.substringBefore(';')?.trim()?.lowercase()
}
