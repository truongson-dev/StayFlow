package com.diid.stayflow.shared.testing

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailLayout
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.shared.infrastructure.mail.MailSettings
import com.diid.stayflow.shared.infrastructure.mail.SmtpMailTransport
import jakarta.mail.Message
import jakarta.mail.internet.MimeMessage
import java.net.URI

/**
 * The real shared mailer and layout wired to a capturing sender, so an adapter test reads what would be sent: who got which
 * subject and body. Mails run at once on the calling thread, without retry pauses.
 */
class MailProbe {
    val sender = CapturingMailSender()
    val settings =
        MailSettings(
            "noreply@stayflow.test",
            URI("https://room.example.test/console/"),
            URI("https://admin.example.test/console/"),
            URI("https://room.example.test/api/support/mail/stayflow-logo.png"),
            URI("https://room.example.test/landing-page/"),
        )
    val mailer = AfterCommitMailer(SmtpMailTransport(sender, settings.from), { it.run() }, pause = {})
    val notices = MailNotices(settings, MailLayout(settings.logo.toString()))

    val messages: List<MimeMessage> get() = sender.messages.toList()

    /** Every recipient address that got a mail, in sending order. */
    fun recipients(): List<String> =
        messages.map {
            it
                .getRecipients(Message.RecipientType.TO)
                .single()
                .toString()
                .substringAfter('<')
                .substringBefore('>')
        }

    fun subjects(): List<String> = messages.map { it.subject }

    /** The plain-text body of every mail sent, one string per mail. */
    fun texts(): List<String> = messages.map { CapturingMailSender.bodies(it).getValue("text/plain") }

    /** Every subject and every text part (plain and HTML) of every mail sent: all that a recipient could read. */
    fun everything(): String =
        messages.joinToString("\n") { (listOf(it.subject) + CapturingMailSender.bodies(it).values).joinToString("\n") }
}
