package com.diid.stayflow.support.domain.service

import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.exception.payloadTooLarge

object SupportMediaPolicy {
    const val MAX_FILES = 5
    const val MAX_BYTES = 10L * 1024 * 1024

    fun type(value: String): String =
        value.trim().lowercase(java.util.Locale.ROOT).also {
            if (it !in
                setOf("image/png", "image/jpeg", "image/webp", "application/pdf")
            ) {
                invalid("Only PNG, JPEG, WebP and PDF are supported", "SUPPORT_MEDIA_UNSUPPORTED_TYPE")
            }
        }

    fun validate(
        type: String,
        bytes: Long,
    ) {
        type(type)
        if (bytes < 1) invalid("Attachment is empty", "SUPPORT_MEDIA_CORRUPT")
        if (bytes > MAX_BYTES) tooLarge()
    }

    /** Only a file over the limit is too large (413); an empty one is corrupt media (400). */
    fun tooLarge(): Nothing =
        payloadTooLarge(
            "Each attachment must be at most 10 MB",
            "SUPPORT_MEDIA_TOO_LARGE",
            mapOf("maxBytes" to MAX_BYTES),
        )

    fun count(
        existing: Int,
        incoming: Int,
    ) {
        if (incoming < 1 || existing + incoming > MAX_FILES) {
            invalid("At most 5 attachments per ticket content or message", "SUPPORT_TOO_MANY_ATTACHMENTS", mapOf("max" to MAX_FILES))
        }
    }
}
