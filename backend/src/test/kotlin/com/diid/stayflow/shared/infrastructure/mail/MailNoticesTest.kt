package com.diid.stayflow.shared.infrastructure.mail

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.URI

class MailNoticesTest {
    private val settings =
        MailSettings(
            "noreply@stayflow.test",
            URI("https://room.example.test/console/"),
            URI("https://admin.example.test/console/"),
            URI("https://room.example.test/api/support/mail/stayflow-logo.png"),
            URI("https://room.example.test/landing-page/"),
        )
    private val notices = MailNotices(settings, MailLayout(settings.logo.toString()))

    @Test fun `a notice greets by name, escapes content and links into the Console`() {
        val mail =
            notices.compose(
                "an@x.test",
                "An <b>",
                "Tiêu đề",
                "Đã có thay đổi",
                listOf("Nội dung <i>"),
                listOf(MailDetail("Cơ sở", "Sông & Hàn")),
                "Mở StayFlow",
                "/owner/subscriptions",
            )
        assertEquals("an@x.test", mail.to)
        assertEquals("Tiêu đề", mail.subject)
        assertTrue(mail.text.contains("Xin chào An <b>,"), mail.text)
        assertTrue(mail.text.contains("Mở StayFlow: https://room.example.test/console/owner/subscriptions"), mail.text)
        assertTrue(mail.html.contains("An &lt;b&gt;"), mail.html)
        assertTrue(mail.html.contains("Sông &amp; Hàn"), mail.html)
        assertFalse(mail.html.contains("<i>"))
    }

    @Test fun `only an Admin page opens on the admin console and every other page on the public one`() {
        for ((path, origin) in listOf(
            "/admin/subscriptions" to "https://admin.example.test/console",
            "/owner/subscriptions" to "https://room.example.test/console",
            "/provider/tickets" to "https://room.example.test/console",
            "/administrators" to "https://room.example.test/console",
        )) {
            val mail = notices.compose("an@x.test", null, "S", "H", listOf("P"), actionLabel = "Mở", consolePath = path)
            assertTrue(mail.text.contains("Mở: $origin$path"), mail.text)
        }
    }

    @Test fun `a notice without a name or button still renders`() {
        val mail = notices.compose("an@x.test", null, "S", "H", listOf("P"))
        assertTrue(mail.text.contains("Xin chào,"), mail.text)
        assertFalse(mail.text.contains("https://room.example.test/console"), mail.text)
    }
}
