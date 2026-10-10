package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.MessageUpload
import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import java.nio.ByteBuffer
import java.security.MessageDigest

/** Includes immutable original input, so edits do not change send idempotency. */
internal object MessagePayloadFingerprint {
    fun compute(
        body: String?,
        attachments: List<MessageUpload>,
        storage: MessageMediaStorage,
        extraFields: List<String> = emptyList(),
    ): String {
        val digest = MessageDigest.getInstance("SHA-256")

        fun field(value: String?) {
            val bytes = (value ?: "").toByteArray(Charsets.UTF_8)
            digest.update(ByteBuffer.allocate(4).putInt(bytes.size).array())
            digest.update(bytes)
        }
        field(body)
        attachments.forEach {
            field(it.originalFilename)
            field(it.mediaType)
            field(storage.digest(it.content))
        }
        extraFields.forEach(::field)
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
