package com.diid.stayflow.shared.infrastructure.mail

import jakarta.mail.internet.InternetAddress
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper

/** Raised when no SMTP host is configured; retrying cannot help, so the mailer drops the mail with a log line. */
class MailTransportUnavailable : RuntimeException("Mail transport is not configured")

/** Hands one mail to the mail server. Throws when the server refuses it. */
fun interface MailTransport {
    fun send(mail: OutboundMail)
}

/** Sends from the shared no-reply [from] address as "StayFlow"; with no [sender] (no `spring.mail.host`) every send is unavailable. */
class SmtpMailTransport(
    private val sender: JavaMailSender?,
    from: String,
) : MailTransport {
    private val from = InternetAddress(from, true).apply { if (personal.isNullOrBlank()) setPersonal(SENDER_NAME, Charsets.UTF_8.name()) }

    override fun send(mail: OutboundMail) {
        val transport = sender ?: throw MailTransportUnavailable()
        val message = transport.createMimeMessage()
        MimeMessageHelper(message, true, Charsets.UTF_8.name()).apply {
            setFrom(this@SmtpMailTransport.from)
            setTo(mail.to)
            mail.replyTo?.let(::setReplyTo)
            setSubject(mail.subject)
            setText(mail.text, mail.html)
        }
        transport.send(message)
    }

    private companion object {
        const val SENDER_NAME = "StayFlow"
    }
}
