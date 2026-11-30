package com.diid.stayflow.support.adapter.outbound.email

import com.diid.stayflow.shared.bootstrap.config.LocalizationConfiguration
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailLayout
import com.diid.stayflow.shared.infrastructure.mail.SmtpMailTransport
import com.diid.stayflow.shared.testing.CapturingMailSender
import com.diid.stayflow.shared.testing.CapturingMailSender.Companion.bodies
import com.diid.stayflow.support.application.port.outbound.SupportAgencyContact
import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.model.TrialRequestCancelReason
import jakarta.mail.Message
import jakarta.mail.Multipart
import jakarta.mail.Part
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeMessage
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class EmailTrialRequestMailTest {
    private val contents =
        TrialRequestMailContents(
            LocalizationConfiguration().messageSource(),
            "https://room.example.test/console/",
            "https://room.example.test/landing-page",
        )
    private val layout = MailLayout("https://room.example.test/api/support/mail/stayflow-logo.png")
    private val agencyA = SupportAgencyContact("agency-a", "Đại lý <A>", "a@agency.test", "0902000001")
    private val agencyB = SupportAgencyContact("agency-b", "Agency B", "b@agency.test", null)

    private fun mail(
        sender: CapturingMailSender?,
        from: String = "noreply@stayflow.test",
    ) = EmailTrialRequestMail(AfterCommitMailer(SmtpMailTransport(sender, from), { it.run() }, pause = {}), contents, layout)

    // 17:05:09 UTC is 00:05:09 the next day in Vietnam.
    private fun request(
        language: String = "vi",
        note: String? = null,
    ) = TrialRequest.submit(
        "id",
        "TR-43YN",
        "An <b>&</b>",
        "0901000001",
        "an@example.test",
        "Khách sạn 30 phòng\nỞ Đà Nẵng",
        note,
        language,
        Instant.parse("2026-09-13T17:05:09Z"),
    )

    private fun cancelled(
        reason: TrialRequestCancelReason,
        language: String = "vi",
    ) = request(language).cancel(reason, "Ghi chú nội bộ", Instant.parse("2026-09-14T00:00:00Z"))

    private fun MimeMessage.to() = (getRecipients(Message.RecipientType.TO).single() as InternetAddress).address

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

    @Test fun `receipt goes to the visitor from the no-reply sender as escaped HTML with a plain-text twin and no attachment`() {
        val sender = CapturingMailSender()
        mail(sender).received(request())
        val message = sender.messages.single()
        val from = message.from.single() as InternetAddress
        assertEquals("noreply@stayflow.test", from.address)
        assertEquals("StayFlow", from.personal)
        assertEquals("an@example.test", message.to())
        assertNull(message.replyTo.singleOrNull { (it as InternetAddress).address != "noreply@stayflow.test" })
        assertEquals("[StayFlow] Xác nhận đăng ký dùng thử – Mã TR-43YN", message.subject)
        val html = message.html()
        assertTrue(html.contains("Kính gửi Quý khách An &lt;b&gt;&amp;&lt;/b&gt;,"), html)
        assertFalse(html.contains("<b>&</b>"))
        assertTrue(html.contains("Khách sạn 30 phòng<br>Ở Đà Nẵng"))
        assertTrue(html.contains("lang=\"vi\""))
        assertTrue(html.contains("src=\"https://room.example.test/api/support/mail/stayflow-logo.png\""), html)
        assertFalse(html.contains("cid:"))
        assertTrue(html.contains("Trân trọng,<br>Đội ngũ StayFlow"), html)
        // Only the closed-request mail lays its details out as icon tiles.
        assertFalse(html.contains("/api/support/mail/icon-"), html)
        // Every mail ends with the provider and links into the website, whose root may be configured without a trailing slash.
        assertTrue(html.contains("Công ty TNHH Phát triển Trí tuệ số (DiiD)"), html)
        assertTrue(html.contains("href=\"mailto:info@diid.vn\""), html)
        assertTrue(html.contains("href=\"https://room.example.test/landing-page/\""), html)
        assertTrue(html.contains("href=\"https://room.example.test/landing-page/chinh-sach-bao-mat\""), html)
        assertEquals(listOf("text/plain", "text/html"), message.leaves().map { it.contentType.substringBefore(';').lowercase() })
        assertTrue(message.leaves().none { it.disposition != null })
        val text = message.text()
        assertTrue(text.contains("[x] Nhận đăng ký"), text)
        assertTrue(text.contains("[ ] Đại lý tiếp nhận"), text)
        assertTrue(message.html().contains("background:#EDF6F8;border:1px solid #B6D6DF;border-radius:999px"), message.html())
        assertTrue(text.contains("[ ] Hoàn tất"), text)
        assertTrue(text.contains("- Mã đăng ký: TR-43YN"), text)
        assertTrue(text.contains("- Thời gian đăng ký: 14/09/2026 00:05 (GMT+7)"), text)
        assertFalse(text.contains("Ghi chú"), text)
        assertTrue(text.contains("Nếu Quý khách không thực hiện đăng ký này, vui lòng bỏ qua email."), text)
        assertTrue(text.contains("Trân trọng,\nĐội ngũ StayFlow"), text)
        assertTrue(text.contains("188 Đường 30 tháng 4, Phường Hòa Cường, Thành phố Đà Nẵng, Việt Nam"), text)
        assertTrue(text.contains("Chính sách bảo mật: https://room.example.test/landing-page/chinh-sach-bao-mat"), text)
    }

    @Test fun `receipt repeats the visitor note when there is one`() {
        val sender = CapturingMailSender()
        mail(sender).received(request(note = "Gọi sau 17h <nhé>"))
        assertTrue(
            sender.messages
                .single()
                .text()
                .contains("- Ghi chú: Gọi sau 17h <nhé>"),
        )
        assertTrue(
            sender.messages
                .single()
                .html()
                .contains("Gọi sau 17h &lt;nhé&gt;"),
        )
    }

    @Test fun `visitor mails follow the language of the form`() {
        val sender = CapturingMailSender()
        val mail = mail(sender, "StayFlow Support <noreply@stayflow.test>")
        mail.received(request("en"))
        mail.received(request("ko"))
        mail.claimed(request("en"), agencyB)
        mail.claimed(request("ko"), agencyB)
        mail.completed(request("en"), agencyB)
        mail.completed(request("ko"), agencyB)
        mail.cancelled(cancelled(TrialRequestCancelReason.UNREACHABLE, "en"))
        mail.cancelled(cancelled(TrialRequestCancelReason.UNREACHABLE, "ko"))
        assertEquals(
            listOf(
                "[StayFlow] Trial registration confirmation – Code TR-43YN",
                "[StayFlow] 무료 체험 신청 확인 – 신청 코드 TR-43YN",
                "[StayFlow] Trial registration accepted by an agency – Code TR-43YN",
                "[StayFlow] 무료 체험 신청 대리점 인수 안내 – 신청 코드 TR-43YN",
                "[StayFlow] Getting started completed – Code TR-43YN",
                "[StayFlow] 사용 시작 안내 완료 – 신청 코드 TR-43YN",
                "[StayFlow] Trial registration closed – Code TR-43YN",
                "[StayFlow] 무료 체험 신청 종료 안내 – 신청 코드 TR-43YN",
            ),
            sender.messages.map { it.subject },
        )
        assertEquals(
            "StayFlow Support",
            (
                sender.messages
                    .first()
                    .from
                    .single() as InternetAddress
            ).personal,
        )
        assertTrue(sender.messages[0].text().contains("Dear An <b>&</b>,"))
        assertTrue(sender.messages[0].text().contains("- Registered at: 14/09/2026 00:05 (GMT+7)"))
        assertTrue(sender.messages[1].text().contains("- 신청 일시: 2026.09.14 00:05 (GMT+7)"))
        assertTrue(sender.messages[2].text().contains("Agency B, an official StayFlow agency, has accepted your trial registration"))
        assertTrue(sender.messages[2].text().contains("[x] Accepted by an agency"))
        assertTrue(sender.messages[4].html().contains(">Download the StayFlow apps<"))
        assertTrue(sender.messages[1].html().contains("href=\"https://room.example.test/landing-page/ko/privacy-policy\""))
        assertTrue(sender.messages[6].html().contains("href=\"https://room.example.test/landing-page/privacy-policy\""))
    }

    @Test fun `claim names the Agency contact and replies reach the Agency`() {
        val sender = CapturingMailSender()
        val mail = mail(sender)
        mail.claimed(request(), agencyA)
        mail.claimed(request(), agencyB)
        val (withPhone, withoutPhone) = sender.messages
        assertEquals("an@example.test", withPhone.to())
        assertEquals("a@agency.test", (withPhone.replyTo.single() as InternetAddress).address)
        assertEquals("[StayFlow] Đăng ký dùng thử đã được đại lý tiếp nhận – Mã TR-43YN", withPhone.subject)
        assertTrue(withPhone.html().contains("Đại lý &lt;A&gt;, đại lý chính thức của StayFlow, đã tiếp nhận"))
        // The Agency already works with the visitor, so only the receipt keeps the "did not register" notice.
        assertFalse(withPhone.text().contains("Nếu Quý khách không thực hiện đăng ký này"), withPhone.text())
        assertTrue(withPhone.text().contains("- Số điện thoại: 0902000001"))
        assertTrue(withPhone.text().contains("- Email: a@agency.test"))
        assertTrue(withPhone.text().contains("[x] Đại lý tiếp nhận"))
        assertTrue(withPhone.text().contains("[ ] Hoàn tất"))
        assertFalse(withoutPhone.text().contains("Số điện thoại"))
        assertEquals("b@agency.test", (withoutPhone.replyTo.single() as InternetAddress).address)
    }

    @Test fun `completion ticks every step and replies reach the Agency`() {
        val sender = CapturingMailSender()
        mail(sender).completed(request(), agencyA)
        val message = sender.messages.single()
        assertEquals("an@example.test", message.to())
        assertEquals("a@agency.test", (message.replyTo.single() as InternetAddress).address)
        assertEquals("[StayFlow] Hoàn tất hướng dẫn bắt đầu sử dụng – Mã TR-43YN", message.subject)
        val text = message.text()
        assertTrue(text.contains("[x] Nhận đăng ký"), text)
        assertTrue(text.contains("[x] Đại lý tiếp nhận"), text)
        assertTrue(text.contains("[x] Hoàn tất"), text)
        assertFalse(text.contains("Nếu Quý khách không thực hiện đăng ký này"), text)
        assertFalse(text.contains("lựa chọn đồng hành"), text)
        assertTrue(text.contains("- Số điện thoại: 0902000001"), text)
        assertTrue(
            message.html().contains(
                "Đại lý &lt;A&gt;, đại lý chính thức của StayFlow, đã hoàn tất việc hướng dẫn Quý khách bắt đầu sử dụng StayFlow.",
            ),
        )
        // The visitor may have no account yet, so the only button leads to the app downloads on the website.
        assertTrue(message.html().contains("href=\"https://room.example.test/landing-page/#ung-dung\""), message.html())
        assertTrue(message.html().contains(">Tải ứng dụng StayFlow<"), message.html())
        assertTrue(text.contains("Tải ứng dụng StayFlow: https://room.example.test/landing-page/#ung-dung"), text)
    }

    @Test fun `cancellation names its reason in the details without a tracker or the internal note`() {
        val sender = CapturingMailSender()
        val mail = mail(sender)
        mail.cancelled(cancelled(TrialRequestCancelReason.UNREACHABLE))
        mail.cancelled(cancelled(TrialRequestCancelReason.NO_LONGER_NEEDED))
        mail.cancelled(cancelled(TrialRequestCancelReason.OTHER))
        val (unreachable, unwanted, other) = sender.messages
        for (message in sender.messages) {
            val offersRegistration = message != unwanted
            assertEquals("an@example.test", message.to())
            assertNull(message.replyTo.singleOrNull { (it as InternetAddress).address != "noreply@stayflow.test" })
            assertEquals("[StayFlow] Đăng ký dùng thử đã được đóng – Mã TR-43YN", message.subject)
            assertFalse(message.text().contains("[x]") || message.text().contains("[ ]"))
            assertFalse(message.text().contains("Ghi chú nội bộ") || message.html().contains("Ghi chú nội bộ"))
            assertTrue(message.text().contains("Kính gửi Quý khách An <b>&</b>,"))
            assertTrue(message.text().contains("Trân trọng,\nĐội ngũ StayFlow"))
            assertTrue(message.text().contains("StayFlow xin thông báo đăng ký dùng thử của Quý khách đã được đóng lại.\n"))
            assertTrue(message.text().contains("Thông tin đăng ký\n- Mã đăng ký: TR-43YN\n"), message.text())
            // The badge turns neutral grey while the button keeps the brand colour.
            assertTrue(message.html().contains("background:#F1F4F5;border:1px solid #D5DDE0;border-radius:999px"), message.html())
            // A visitor who asked to stop keeps only the sentence about registering again, not a button pushing it.
            assertEquals(offersRegistration, message.html().contains("href=\"https://room.example.test/landing-page/dung-thu\""))
            assertEquals(offersRegistration, message.html().contains(">Đăng ký lại&nbsp;&nbsp;&rarr;</a>"))
            // Each detail sits on its own tile, its icon loaded from beside the logo.
            assertTrue(message.html().contains("src=\"https://room.example.test/api/support/mail/icon-code.png\""), message.html())
            assertTrue(message.html().contains("font-weight:700;color:#0B2A33;word-break:break-word;\">TR-43YN</div>"), message.html())
            assertTrue(message.html().contains("<strong style=\"font-weight:700;color:#0B2A33;\">Đội ngũ StayFlow</strong>"))
            assertEquals(message != other, message.html().contains("src=\"https://room.example.test/api/support/mail/icon-reason.png\""))
        }
        assertTrue(unreachable.text().contains("- Lý do: Chưa liên hệ được với Quý khách qua số điện thoại và email đã đăng ký\n"))
        assertTrue(unreachable.text().contains("kiểm tra kỹ số điện thoại, email để đại lý liên hệ được."))
        assertTrue(unwanted.text().contains("- Lý do: Theo nguyện vọng của Quý khách\n"))
        assertTrue(unwanted.text().contains("Quý khách có thể đăng ký lại bất cứ lúc nào trên website StayFlow."))
        // "Other" is explained only in the internal note, so the visitor reads no reason row rather than a vague one.
        assertFalse(other.text().contains("Lý do"), other.text())
        assertTrue(other.text().contains("Nếu vẫn có nhu cầu trải nghiệm StayFlow, Quý khách vui lòng đăng ký lại trên website."))
    }

    @Test fun `each Agency gets its own Vietnamese announcement without the visitor's contact or note`() {
        val sender = CapturingMailSender()
        mail(sender).announced(request("ko", note = "Ghi chú riêng"), listOf(agencyA, agencyB))
        assertEquals(listOf("a@agency.test", "b@agency.test"), sender.messages.map { it.to() })
        for (message in sender.messages) {
            assertEquals(1, message.allRecipients.size)
            assertEquals("[StayFlow] Đăng ký dùng thử mới cần tiếp nhận – Mã TR-43YN", message.subject)
            val text = message.text()
            assertTrue(text.contains("Mở danh sách đăng ký dùng thử: https://room.example.test/console/provider/trial-requests"), text)
            assertTrue(text.contains("- Thời gian đăng ký: 14/09/2026 00:05 (GMT+7)"), text)
            assertTrue(message.html().contains("href=\"https://room.example.test/console/provider/trial-requests\""))
            assertFalse(text.contains("0901000001") || text.contains("an@example.test") || text.contains("Ghi chú riêng"))
            assertFalse(message.html().contains("0901000001") || message.html().contains("an@example.test"))
            assertTrue(text.contains("Quý đại lý vui lòng không phản hồi trực tiếp email này."), text)
        }
        assertTrue(sender.messages[1].text().contains("Kính gửi Quý đại lý Agency B,"))
    }

    @Test fun `one failed announcement does not stop the others and a missing transport never fails the request`() {
        val sender =
            object : CapturingMailSender() {
                override fun doSend(
                    mimeMessages: Array<out MimeMessage>,
                    originalMessages: Array<out Any>?,
                ) {
                    if ((mimeMessages.single().getRecipients(Message.RecipientType.TO).single() as InternetAddress).address ==
                        "a@agency.test"
                    ) {
                        throw org.springframework.mail.MailSendException("down")
                    }
                    super.doSend(mimeMessages, originalMessages)
                }
            }
        mail(sender).announced(request(), listOf(agencyA, agencyB))
        assertEquals(listOf("b@agency.test"), sender.messages.map { it.to() })
        assertDoesNotThrow { mail(null).received(request()) }
    }
}
