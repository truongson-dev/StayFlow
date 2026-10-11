package com.diid.stayflow.shared.testing

import jakarta.mail.Multipart
import jakarta.mail.Part
import jakarta.mail.internet.MimeMessage
import org.springframework.mail.javamail.JavaMailSenderImpl
import java.io.OutputStream
import java.util.concurrent.CopyOnWriteArrayList

/** Runs real MIME serialization but never connects to a server; every prepared message is kept. */
open class CapturingMailSender : JavaMailSenderImpl() {
    val messages = CopyOnWriteArrayList<MimeMessage>()

    override fun doSend(
        mimeMessages: Array<out MimeMessage>,
        originalMessages: Array<out Any>?,
    ) {
        for (message in mimeMessages) {
            message.saveChanges()
            message.writeTo(OutputStream.nullOutputStream())
            messages += message
        }
    }

    companion object {
        /** Decoded text parts of a message keyed by base MIME type, e.g. `text/plain` and `text/html`. */
        fun bodies(part: Part): Map<String, String> =
            when (val content = part.content) {
                is Multipart -> {
                    (0 until content.count).map { bodies(content.getBodyPart(it)) }.fold(emptyMap()) { all, next -> all + next }
                }

                is String -> {
                    mapOf(
                        part.contentType
                            .substringBefore(';')
                            .trim()
                            .lowercase() to content,
                    )
                }

                else -> {
                    emptyMap()
                }
            }
    }
}
