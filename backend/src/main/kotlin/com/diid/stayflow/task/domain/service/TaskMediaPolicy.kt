package com.diid.stayflow.task.domain.service

import com.diid.stayflow.task.domain.exception.invalid

/** Business acceptance, independent of storage and byte-content verification. */
object TaskMediaPolicy {
    private const val IMAGE_BYTES = 10L * 1024 * 1024
    private const val VIDEO_BYTES = 50L * 1024 * 1024

    fun accept(declaredType: String): TaskMediaAcceptance {
        val type = declaredType.substringBefore(';').trim().lowercase()
        val limit =
            when (type) {
                "image/jpeg", "image/png", "image/webp" -> IMAGE_BYTES
                "video/mp4", "video/webm", "video/quicktime" -> VIDEO_BYTES
                else -> invalid("Unsupported media type", "TASK_MEDIA_UNSUPPORTED_TYPE")
            }
        return TaskMediaAcceptance(type, limit)
    }

    fun validateStored(
        accepted: TaskMediaAcceptance,
        actualType: String,
        sizeBytes: Long,
    ) {
        if (actualType != accepted.mediaType || sizeBytes <= 0 || sizeBytes > accepted.maxBytes) {
            invalid("Stored media violates Task media acceptance")
        }
    }
}

data class TaskMediaAcceptance internal constructor(
    val mediaType: String,
    val maxBytes: Long,
)
