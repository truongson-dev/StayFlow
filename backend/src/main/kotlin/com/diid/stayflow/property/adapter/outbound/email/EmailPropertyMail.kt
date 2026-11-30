package com.diid.stayflow.property.adapter.outbound.email

import com.diid.stayflow.property.application.port.outbound.PropertyMail
import com.diid.stayflow.property.application.port.outbound.PropertyMailContact
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** Vietnamese hotel and client notices, queued on the shared mailer so they leave only after the change commits. */
class EmailPropertyMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
) : PropertyMail {
    override fun hotelOpenedForNewOwner(
        owner: PropertyMailContact,
        hotel: String,
        timeZone: String,
        agency: PropertyMailContact?,
        usesExistingLogin: Boolean,
        trialEndsAt: Instant?,
    ) {
        val login =
            if (usesExistingLogin) {
                "Email này đã có tài khoản StayFlow, nên bạn đăng nhập bằng mật khẩu hiện có của email đó."
            } else {
                "Đại lý đã đặt mật khẩu ban đầu cho bạn. Hãy đăng nhập bằng email này và đổi mật khẩu ngay lần đầu."
            }
        val trial = trialEndsAt?.let { "Gói dùng thử miễn phí đã bắt đầu và kéo dài đến ${formatted(it, timeZone)}." }
        mailer.send(
            notices.compose(
                to = owner.email,
                name = owner.name,
                subject = "Khách sạn $hotel đã được mở trên StayFlow",
                heading = "Tài khoản Chủ khách sạn của bạn đã sẵn sàng",
                paragraphs = listOfNotNull("Khách sạn $hotel đã được tạo trên StayFlow cho bạn.", trial, login),
                details = listOfNotNull(MailDetail("Khách sạn", hotel), agency?.let { MailDetail("Đại lý quản lý", it.name) }),
                actionLabel = "Mở StayFlow",
                consolePath = "/owner/settings",
            ),
        )
    }

    override fun availabilityChanged(
        to: PropertyMailContact,
        forOwner: Boolean,
        hotel: String,
        suspended: Boolean,
    ) {
        val heading = if (suspended) "Khách sạn $hotel đã bị tạm ngưng" else "Khách sạn $hotel đã hoạt động trở lại"
        mailer.send(
            notices.compose(
                to = to.email,
                name = to.name,
                subject = heading,
                heading = heading,
                paragraphs =
                    listOf(
                        if (suspended) {
                            "Khách sạn đã được tạm ngưng hoạt động trên StayFlow. Nhân viên và khách của khách sạn chưa thể dùng các chức năng vận hành cho đến khi khách sạn được mở lại."
                        } else {
                            "Khách sạn đã được mở lại và có thể vận hành bình thường trên StayFlow."
                        },
                    ),
                details = listOf(MailDetail("Khách sạn", hotel)),
                actionLabel = "Mở StayFlow",
                consolePath = if (forOwner) "/owner/settings" else "/provider/clients",
            ),
        )
    }

    override fun hotelsMovedForOwner(
        owner: PropertyMailContact,
        hotels: List<String>,
        agency: PropertyMailContact,
    ) {
        mailer.send(
            notices.compose(
                to = owner.email,
                name = owner.name,
                subject = "Đại lý quản lý khách sạn của bạn đã thay đổi",
                heading = "Đại lý quản lý đã thay đổi",
                paragraphs =
                    listOf(
                        "Khách sạn của bạn nay do đại lý ${agency.name} quản lý trên StayFlow. Gói và dữ liệu của bạn không thay đổi.",
                    ),
                details = listOf(MailDetail("Khách sạn", hotels.joinToString("\n")), MailDetail("Đại lý mới", agency.name)),
                actionLabel = "Mở StayFlow",
                consolePath = "/owner/settings",
            ),
        )
    }

    override fun hotelsReceived(
        agency: PropertyMailContact,
        hotels: List<String>,
    ) {
        mailer.send(
            notices.compose(
                to = agency.email,
                name = agency.name,
                subject = "Đại lý của bạn nhận thêm ${hotels.size} khách sạn",
                heading = "Bạn vừa nhận thêm khách sạn",
                paragraphs = listOf("Các khách sạn dưới đây đã được chuyển sang đại lý của bạn và hiện do đại lý của bạn quản lý."),
                details = listOf(MailDetail("Khách sạn", hotels.joinToString("\n"))),
                actionLabel = "Xem khách hàng",
                consolePath = "/provider/clients",
            ),
        )
    }

    private fun formatted(
        at: Instant,
        timeZone: String,
    ): String = DATE.format(at.atZone(ZoneId.of(timeZone)))

    private companion object {
        val DATE: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm 'ngày' dd/MM/yyyy")
    }
}
