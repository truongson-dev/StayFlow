package com.diid.stayflow.authentication.adapter.outbound.email

import com.diid.stayflow.authentication.adapter.outbound.email.SmtpVerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.shared.bootstrap.config.LocalizationConfiguration
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeMessage
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.mail.javamail.JavaMailSenderImpl
import java.security.SecureRandom
import java.time.Clock
import java.time.Instant

/**
 * Sends one message only after explicit opt-in and complete configuration.
 * Requires STARTTLS by default, or implicit TLS when explicitly selected. Success confirms SMTP acceptance, not inbox delivery.
 * The generated code is test data only; it is not linked to an account or stored challenge.
 */
@EnabledIfEnvironmentVariable(named = "AUTH_SMTP_LIVE_ENABLED", matches = "true")
@org.junit.jupiter.api.Tag("live")
class SmtpVerificationEmailLiveTest {
    @Test
    fun `production adapter sends one message to the configured recipient`() {
        val recipient = singleAddress("AUTH_SMTP_LIVE_RECIPIENT")
        val from = singleAddress("AUTHENTICATION_EMAIL_FROM")
        val host = required("SPRING_MAIL_HOST")
        val port = required("SPRING_MAIL_PORT").toIntOrNull()
        require(port != null && port in 1..65535) { "SPRING_MAIL_PORT must be a valid port number" }
        val username = required("SPRING_MAIL_USERNAME")
        val password = required("SPRING_MAIL_PASSWORD")
        val implicitTls =
            when (System.getenv("AUTH_SMTP_LIVE_IMPLICIT_TLS")) {
                null, "false" -> false
                "true" -> true
                else -> throw IllegalArgumentException("AUTH_SMTP_LIVE_IMPLICIT_TLS must be true or false")
            }
        val sender =
            ReceiptMailSender().apply {
                this.host = host
                this.port = port
                this.username = username
                this.password = password
                javaMailProperties.apply {
                    setProperty("mail.smtp.auth", "true")
                    // Both modes require TLS before authenticating or sending the message.
                    setProperty("mail.smtp.ssl.enable", implicitTls.toString())
                    setProperty("mail.smtp.ssl.checkserveridentity", "true")
                    setProperty("mail.smtp.starttls.enable", (!implicitTls).toString())
                    setProperty("mail.smtp.starttls.required", (!implicitTls).toString())
                    setProperty("mail.smtp.connectiontimeout", "5000")
                    setProperty("mail.smtp.timeout", "5000")
                    setProperty("mail.smtp.writetimeout", "5000")
                    setProperty("mail.debug", "false")
                    setProperty("mail.debug.auth", "false")
                }
            }
        val code = SecureRandom().nextInt(1_000_000).toString().padStart(6, '0')
        try {
            SmtpVerificationEmail(
                sender,
                from,
                LocalizationConfiguration().messageSource(),
                Clock.systemUTC(),
                VerificationMailLayout(required("AUTHENTICATION_MAIL_LOGO_URL")),
                required("STAYFLOW_WEBSITE_URL").trimEnd('/') + "/",
                System.getenv("AUTHENTICATION_CONSOLE_URL")?.takeIf(String::isNotBlank) ?: required("SUPPORT_CONSOLE_URL"),
            ).send(
                recipient,
                null,
                ChallengePurpose.EMAIL_VERIFICATION,
                code,
                Instant.now().plusSeconds(600),
            )
        } catch (_: Exception) {
            // Never attach transport exceptions: they can contain server, account or message details.
            throw AssertionError("Live SMTP send failed; server acceptance was not confirmed.")
        }
    }

    private fun required(name: String): String =
        System.getenv(name)?.takeIf(String::isNotBlank)
            ?: throw IllegalArgumentException("Required setting $name is missing")

    private fun singleAddress(name: String): String {
        val value = required(name)
        try {
            val addresses = InternetAddress.parse(value, true)
            require(addresses.size == 1 && !addresses[0].isGroup)
            addresses[0].validate()
            return addresses[0].address
        } catch (_: Exception) {
            throw IllegalArgumentException("$name must contain exactly one valid email address")
        }
    }

    private class ReceiptMailSender : JavaMailSenderImpl() {
        private var attempted = false

        override fun doSend(
            mimeMessages: Array<out MimeMessage>,
            originalMessages: Array<out Any>?,
        ) {
            check(!attempted && mimeMessages.size == 1) { "The live smoke test permits one message attempt" }
            attempted = true
            super.doSend(mimeMessages, originalMessages)
            // Keep the live-run log private; this ID allows an exact inbox lookup without exposing the code or body.
            println("SMTP_SMOKE_MESSAGE_ID=${mimeMessages.single().messageID}")
        }
    }
}
