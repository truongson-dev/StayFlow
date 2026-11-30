package com.diid.stayflow.support.domain.model

import com.diid.stayflow.support.domain.exception.invalid
import java.time.Instant

data class SupportAttachment(
    val id: String,
    val ticketId: String,
    val messageId: String?,
    val storageKey: String,
    val originalFilename: String,
    val contentType: String,
    val sizeBytes: Long,
    val createdAt: Instant,
) {
    init {
        if (id.isBlank() || ticketId.isBlank() || storageKey.isBlank() || originalFilename.isBlank() ||
            originalFilename.length > 255
        ) {
            invalid("Invalid attachment metadata")
        }
        com.diid.stayflow.support.domain.service.SupportMediaPolicy
            .validate(contentType, sizeBytes)
    }
}
