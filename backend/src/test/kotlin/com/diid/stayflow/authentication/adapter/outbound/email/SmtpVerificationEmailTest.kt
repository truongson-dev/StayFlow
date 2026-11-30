package com.diid.stayflow.authentication.adapter.outbound.email

import com.diid.stayflow.authentication.application.port.outbound.EmailDeliveryUnavailable
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.shared.bootstrap.config.LocalizationConfiguration
import com.diid.stayflow.shared.testing.CapturingMailSender
import com.diid.stayflow.shared.testing.CapturingMailSender.Companion.bodies
import jakarta.mail.Message
import jakarta.mail.Multipart
import jakarta.mail.Part
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeMessage
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.context.i18n.LocaleContextHolder
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Locale
import java.util.concurrent.Executor

class SmtpVerificationEmailTest {
    private val messages = LocalizationConfiguration().messageSource()

    // The challenge was issued at 00:50 with the 10-minute lifetime; the mail goes out a few seconds later.
    private val clock = Clock.fixed(Instant.parse("2026-09-06T00:50:04Z"), ZoneOffset.UTC)
    private val expiresAt = Instant.parse("2026-09-06T01:00:00Z")
    private val layout = VerificationMailLayout("https://room.example.test/api/authentication/mail/stayflow-logo.png")

    private fun adapter(
        sender: CapturingMailSender?,
        from: String = "sender@example.test",
        console: String = "https://console.example.test/console",
    ) = SmtpVerificationEmail(sender, from, messages, clock, layout, "https://room.example.test/landing-page/", console)

    private fun MimeMessage.html() = bodies(this).getValue("text/html")

    private fun MimeMessage.text() = bodies(this).getValue("text/plain")

    /** Every leaf part; a mail with only its HTML and text twins carries no attachment for clients to list. */
    private fun MimeMessage.leaves(): List<Part> {
        fun parts(part: Part): List<Part> =
            when (val content = part.content) {
                is Multipart -> (0 until content.count).flatMap { parts(content.getBodyPart(it)) }
                else -> listOf(part)
            }
        return parts(this)
    }

    @AfterEach
    fun resetLocale() = LocaleContextHolder.resetLocaleContext()

    @Test
    fun `every code purpose goes from the StayFlow no-reply sender as escaped HTML with a plain-text twin and no attachment`() {
        val transport = CapturingMailSender()
        val adapter = adapter(transport)
        LocaleContextHolder.setLocale(Locale.ENGLISH)
        val codePurposes = ChallengePurpose.entries.filter { it != ChallengePurpose.PASSWORD_RESET_LINK }
        for (purpose in codePurposes) {
            adapter.send("recipient@example.test", "An <b>&</b>", purpose, "000000", expiresAt)
            val message = transport.messages.last()
            val from = message.from.single() as InternetAddress
            assertEquals("sender@example.test", from.address)
            assertEquals("StayFlow", from.personal)
            assertEquals("recipient@example.test", (message.getRecipients(Message.RecipientType.TO).single() as InternetAddress).address)
            assertEquals(
                when (purpose) {
                    ChallengePurpose.EMAIL_VERIFICATION -> "[StayFlow] Sign-in verification code"
                    ChallengePurpose.PASSWORD_RESET -> "[StayFlow] Password reset verification code"
                    ChallengePurpose.PASSWORD_RESET_LINK -> "[StayFlow] Reset your Owner account password"
                    ChallengePurpose.ACTION_VERIFICATION -> "[StayFlow] Action verification code"
                },
                message.subject,
            )
            assertEquals(listOf("text/plain", "text/html"), message.leaves().map { it.contentType.substringBefore(';').lowercase() })
            assertTrue(message.leaves().none { it.disposition != null })
            val html = message.html()
            assertTrue(html.contains("Dear An &lt;b&gt;&amp;&lt;/b&gt;,"), html)
            assertFalse(html.contains("<b>&</b>"))
            assertTrue(html.contains(">000000</div>"), html)
            assertTrue(html.contains("src=\"https://room.example.test/api/authentication/mail/stayflow-logo.png\""), html)
            assertFalse(html.contains("cid:"))
            assertFalse(html.contains("reset-password"), html)
            val text = message.text()
            assertTrue(text.contains("Verification code: 000000"), text)
            assertTrue(text.contains("This code is valid for 10 minutes and can be used only once."), text)
            assertTrue(text.contains("Kind regards,\nThe StayFlow Team"), text)
        }
        assertEquals(codePurposes.size, transport.messages.size)
    }

    @Test
    fun `the reset link mail opens the console reset page with the token in place of a code`() {
        val transport = CapturingMailSender()
        val adapter = adapter(transport, console = "https://console.example.test/console/")
        val token = "a".repeat(43)
        val link = "https://console.example.test/console/reset-password#token=$token"
        val expected =
            listOf(
                Locale.ENGLISH to ("[StayFlow] Reset your Owner account password" to "Reset password: $link"),
                Locale.forLanguageTag("vi") to ("[StayFlow] Đặt lại mật khẩu tài khoản Chủ khách sạn" to "Đặt lại mật khẩu: $link"),
                Locale.KOREAN to ("[StayFlow] 호텔 소유자 계정 비밀번호 재설정" to "비밀번호 재설정: $link"),
            )
        for ((locale, text) in expected) {
            LocaleContextHolder.setLocale(locale)
            adapter.send("owner@example.test", "Lan", ChallengePurpose.PASSWORD_RESET_LINK, token, clock.instant().plusSeconds(900))
            val message = transport.messages.last()
            assertEquals(text.first, message.subject, "subject for $locale")
            assertTrue(message.html().contains("href=\"$link\""), message.html())
            assertTrue(message.text().contains("${text.second}\n"), message.text())
        }
        val english = transport.messages.first()
        assertTrue(english.html().contains(">Reset password</a>"), english.html())
        assertTrue(english.text().contains("This link is valid for 15 minutes and can be used only once."), english.text())
        assertFalse(english.html().contains("Verification code"), english.html())
        assertFalse(english.text().contains("Verification code"), english.text())
    }

    @Test
    fun `the reset link mail refuses anything but a random token`() {
        val transport = CapturingMailSender()
        LocaleContextHolder.setLocale(Locale.ENGLISH)
        assertThrows(IllegalArgumentException::class.java) {
            adapter(transport).send("owner@example.test", null, ChallengePurpose.PASSWORD_RESET_LINK, "123456", expiresAt)
        }
        assertTrue(transport.messages.isEmpty())
    }

    @Test
    fun `the console url must be a bare absolute http origin with its base path`() {
        val rejected = listOf("console.example.test/console", "https://user:pw@console.example.test", "https://console.example.test/?x=1")
        for (console in rejected) {
            assertThrows(IllegalArgumentException::class.java, { adapter(CapturingMailSender(), console = console) }, console)
        }
    }

    @Test
    fun `an account without a name is still greeted formally`() {
        val transport = CapturingMailSender()
        LocaleContextHolder.setLocale(Locale.forLanguageTag("vi"))
        adapter(transport).send("recipient@example.test", null, ChallengePurpose.PASSWORD_RESET, "123456", expiresAt)
        adapter(transport).send("recipient@example.test", "  ", ChallengePurpose.PASSWORD_RESET, "123456", expiresAt)
        adapter(transport).send("recipient@example.test", " Lan ", ChallengePurpose.PASSWORD_RESET, "123456", expiresAt)
        val (missing, blank, named) = transport.messages
        assertTrue(missing.text().contains("Kính gửi Anh/Chị,\n"), missing.text())
        assertTrue(blank.text().contains("Kính gửi Anh/Chị,\n"), blank.text())
        assertTrue(named.text().contains("Kính gửi Anh/Chị Lan,\n"), named.text())
    }

    @Test
    fun `the footer names the provider and links into the website in the mail language`() {
        val transport = CapturingMailSender()
        LocaleContextHolder.setLocale(Locale.forLanguageTag("vi"))
        adapter(transport).send("recipient@example.test", "Lan", ChallengePurpose.EMAIL_VERIFICATION, "123456", expiresAt)
        LocaleContextHolder.setLocale(Locale.KOREAN)
        adapter(transport).send("recipient@example.test", "Lan", ChallengePurpose.EMAIL_VERIFICATION, "123456", expiresAt)
        val (vi, ko) = transport.messages
        val html = vi.html()
        assertTrue(html.contains("Công ty TNHH Phát triển Trí tuệ số (DiiD)"), html)
        assertTrue(html.contains("href=\"mailto:info@diid.vn\""), html)
        assertTrue(html.contains("href=\"https://room.example.test/landing-page/\""), html)
        assertTrue(html.contains("href=\"https://room.example.test/landing-page/chinh-sach-bao-mat\""), html)
        assertTrue(vi.text().contains("188 Đường 30 tháng 4, Phường Hòa Cường, Thành phố Đà Nẵng, Việt Nam"), vi.text())
        assertTrue(ko.html().contains("href=\"https://room.example.test/landing-page/ko/privacy-policy\""), ko.html())
    }

    @Test
    fun `subject and body follow the request language and fall back to Vietnamese`() {
        val transport = CapturingMailSender()
        val adapter = adapter(transport)
        val expected =
            listOf(
                Locale.forLanguageTag("vi") to
                    ("[StayFlow] Mã xác minh đăng nhập" to "Mã có hiệu lực trong 10 phút và chỉ sử dụng được một lần."),
                Locale.KOREAN to ("[StayFlow] 로그인 인증 코드" to "이 코드는 10분 동안 유효하며 한 번만 사용할 수 있습니다."),
                Locale.forLanguageTag("en-US") to
                    ("[StayFlow] Sign-in verification code" to "This code is valid for 10 minutes and can be used only once."),
                Locale.FRENCH to ("[StayFlow] Mã xác minh đăng nhập" to "Mã có hiệu lực trong 10 phút và chỉ sử dụng được một lần."),
            )
        for ((locale, text) in expected) {
            LocaleContextHolder.setLocale(locale)
            adapter.send("recipient@example.test", "Lan", ChallengePurpose.EMAIL_VERIFICATION, "123456", expiresAt)
            val message = transport.messages.last()
            assertEquals(text.first, message.subject, "subject for $locale")
            assertTrue(message.text().contains(text.second), "body for $locale")
        }
    }

    @Test
    fun `the expiry rounds the minutes left up and never reads zero`() {
        val transport = CapturingMailSender()
        val adapter = adapter(transport)
        LocaleContextHolder.setLocale(Locale.ENGLISH)
        for ((at, text) in listOf("2026-09-06T00:51:00Z" to "valid for 1 minute ", "2026-09-06T00:50:00Z" to "valid for 1 minute ")) {
            adapter.send("recipient@example.test", null, ChallengePurpose.EMAIL_VERIFICATION, "123456", Instant.parse(at))
            assertTrue(
                transport.messages
                    .last()
                    .text()
                    .contains(text),
                "body for $at",
            )
        }
        LocaleContextHolder.setLocale(Locale.forLanguageTag("vi"))
        adapter.send("recipient@example.test", null, ChallengePurpose.EMAIL_VERIFICATION, "123456", Instant.parse("2026-09-06T00:55:05Z"))
        assertTrue(
            transport.messages
                .last()
                .text()
                .contains("Mã có hiệu lực trong 6 phút"),
        )
    }

    @Test
    fun `a missing transport fails with the shared application error`() {
        assertThrows(EmailDeliveryUnavailable::class.java) {
            adapter(null).send("recipient@example.test", null, ChallengePurpose.PASSWORD_RESET, "123456", expiresAt)
        }
    }

    @Test
    fun `after-commit delivery keeps the caller locale on the mail thread`() {
        val transport = CapturingMailSender()
        val email =
            AfterCommitVerificationEmail(
                adapter(transport),
                Executor {
                    Thread(it).apply { start() }.join()
                },
            )
        LocaleContextHolder.setLocale(Locale.KOREAN)
        TransactionSynchronizationManager.initSynchronization()
        try {
            email.send("recipient@example.test", null, ChallengePurpose.PASSWORD_RESET, "123456", expiresAt)
            LocaleContextHolder.setLocale(Locale.ENGLISH)
            TransactionSynchronizationManager.getSynchronizations().forEach { it.afterCommit() }
        } finally {
            TransactionSynchronizationManager.clearSynchronization()
        }
        assertEquals("[StayFlow] 비밀번호 재설정 인증 코드", transport.messages.single().subject)
    }
}
