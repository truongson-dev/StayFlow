package com.diid.stayflow.authentication.adapter.outbound.email

import com.diid.stayflow.authentication.application.port.outbound.EmailDeliveryUnavailable
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import jakarta.mail.internet.InternetAddress
import org.springframework.context.MessageSource
import org.springframework.context.i18n.LocaleContextHolder
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper
import java.net.URI
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Locale

/**
 * Sends mail using the account address and challenge details supplied by the application, as HTML with a plain-text
 * alternative from the no-reply sender named `StayFlow`, with no attachment.
 * Converts SMTP failures to the shared application error without exposing transport details or OTPs.
 * Text follows the current [LocaleContextHolder] locale (the request's Accept-Language). The expiry is the whole
 * minutes left ("trong 10 phút"): the recipient's time zone is unknown, and a clock time in UTC misleads a hotel's staff.
 * [websiteUrl] is the public website root, ending in `/`, that the footer links into. [consoleUrl] is the Console origin
 * with its base path: the Owner password-reset link mail opens its `/reset-password` page with the token in the fragment,
 * which browsers never send to a server.
 */
class SmtpVerificationEmail(
    private val sender: JavaMailSender?,
    from: String,
    private val messages: MessageSource,
    private val clock: Clock,
    private val layout: VerificationMailLayout,
    private val websiteUrl: String,
    consoleUrl: String,
) : VerificationEmail {
    private val from = InternetAddress(from, true).apply { if (personal.isNullOrBlank()) setPersonal(SENDER_NAME, Charsets.UTF_8.name()) }

    private val consoleRoot =
        consoleUrl.trimEnd('/').also {
            val uri = URI(it)
            require(
                uri.scheme in setOf("https", "http") && uri.host != null && uri.userInfo == null && uri.query == null &&
                    uri.fragment == null,
            ) {
                "Authentication console URL must be an absolute HTTP(S) URL without credentials, query or fragment"
            }
        }

    override fun checkAvailable() {
        if (sender == null) throw EmailDeliveryUnavailable()
    }

    override fun send(
        email: String,
        name: String?,
        purpose: ChallengePurpose,
        code: String,
        expiresAt: Instant,
    ) {
        deliver(email, layout.render(content(name, purpose, code, minutesLeft(expiresAt), LocaleContextHolder.getLocale())))
    }

    private fun deliver(
        email: String,
        mail: RenderedVerificationMail,
    ) {
        val transport = sender ?: throw EmailDeliveryUnavailable()
        try {
            val message = transport.createMimeMessage()
            MimeMessageHelper(message, true, Charsets.UTF_8.name()).apply {
                setFrom(this@SmtpVerificationEmail.from)
                setTo(email)
                setSubject(mail.subject)
                setText(mail.text, mail.html)
            }
            transport.send(message)
        } catch (_: org.springframework.mail.MailException) {
            throw EmailDeliveryUnavailable()
        } catch (_: jakarta.mail.MessagingException) {
            throw EmailDeliveryUnavailable()
        }
    }

    private fun content(
        name: String?,
        purpose: ChallengePurpose,
        code: String,
        minutes: Long,
        locale: Locale,
    ): VerificationMailContent {
        val key =
            when (purpose) {
                ChallengePurpose.PASSWORD_RESET -> "password-reset"
                ChallengePurpose.PASSWORD_RESET_LINK -> "password-reset-link"
                ChallengePurpose.EMAIL_VERIFICATION -> "email-verification"
                ChallengePurpose.ACTION_VERIFICATION -> "action-verification"
            }
        val text = { suffix: String, args: Array<Any>? -> messages.getMessage("authentication.email.$suffix", args, locale) }
        // An account without a display name is still greeted formally, just without a name.
        val greeting =
            name?.trim()?.takeIf { it.isNotEmpty() }?.let { text("greeting.named", arrayOf(it)) }
                ?: text("greeting.anonymous", null)
        // The reset link takes the place of the code: a button opens the Console page, so the recipient types nothing.
        val focus =
            if (purpose == ChallengePurpose.PASSWORD_RESET_LINK) {
                require(code.matches(TOKEN)) { "Reset link requires a random token" }
                VerificationMailFocus.Link(
                    label = text("link-label", null),
                    url = "$consoleRoot/reset-password#token=$code",
                    validity = text("link-validity", arrayOf(minutes)),
                    fallback = text("link-fallback", null),
                )
            } else {
                VerificationMailFocus.Code(text("code-label", null), code, text("validity", arrayOf(minutes)))
            }
        val link = focus is VerificationMailFocus.Link
        return VerificationMailContent(
            language = text("language", null),
            subject = text("subject.$key", null),
            preheader = text(if (link) "preheader-link" else "preheader", arrayOf(minutes)),
            tagline = text("brand.tagline", null),
            heading = text("heading.$key", null),
            greeting = greeting,
            intro = text("intro.$key", null),
            focus = focus,
            securityTitle = text("security.title", null),
            security = listOf(text(if (link) "security.share-link" else "security.share", null), text("unrequested.$key", null)),
            signature = listOf(text("signature.closing", null), text("signature.team", null)),
            footer =
                VerificationMailFooter(
                    notices = listOf(text("footer.automatic", null)),
                    website = text("footer.website", null) to websiteUrl,
                    privacy = text("footer.privacy", null) to websiteUrl + text("footer.privacy-path", null),
                ),
        )
    }

    /** Rounded up and at least one, so a mail sent a moment after the challenge still reads the full lifetime. */
    private fun minutesLeft(expiresAt: Instant): Long {
        val seconds = Duration.between(clock.instant(), expiresAt).seconds
        return maxOf(1, (seconds + SECONDS_PER_MINUTE - 1) / SECONDS_PER_MINUTE)
    }

    private companion object {
        const val SECONDS_PER_MINUTE = 60L
        const val SENDER_NAME = "StayFlow"

        // The reset token as OwnerPasswordResetLinks issues it; anything else is not a link challenge.
        val TOKEN = Regex("[A-Za-z0-9_-]{43}")
    }
}
