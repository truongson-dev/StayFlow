package com.diid.stayflow.staff.adapter.outbound.email

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.staff.application.port.outbound.StaffMail
import com.diid.stayflow.staff.application.port.outbound.StaffMailContact

/** Vietnamese Staff account notices, queued on the shared mailer so they leave only after the change commits. */
class EmailStaffMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
) : StaffMail {
    override fun accountCreated(
        to: StaffMailContact,
        hotel: String,
        usesExistingLogin: Boolean,
    ) {
        val login =
            if (usesExistingLogin) {
                "Email này đã có tài khoản StayFlow, nên bạn đăng nhập bằng mật khẩu hiện có của email đó."
            } else {
                "Quản lý đã đặt mật khẩu ban đầu cho bạn. Hãy đăng nhập bằng email này và đổi mật khẩu ngay lần đầu."
            }
        mailer.send(
            notices.compose(
                to = to.email,
                name = to.name,
                subject = "Tài khoản nhân viên StayFlow của bạn đã được tạo",
                heading = "Tài khoản nhân viên của bạn đã sẵn sàng",
                paragraphs = listOf("Bạn vừa được thêm làm nhân viên của khách sạn $hotel trên StayFlow.", login),
                details = listOf(MailDetail("Khách sạn", hotel)),
            ),
        )
    }

    override fun accountDeactivated(
        to: StaffMailContact,
        hotel: String,
    ) {
        mailer.send(
            notices.compose(
                to = to.email,
                name = to.name,
                subject = "Tài khoản nhân viên của bạn đã bị vô hiệu hóa",
                heading = "Tài khoản nhân viên đã bị vô hiệu hóa",
                paragraphs =
                    listOf(
                        "Tài khoản nhân viên của bạn tại khách sạn $hotel đã bị vô hiệu hóa. Mọi phiên đăng nhập đã bị đăng xuất và bạn chưa thể đăng nhập cho đến khi được kích hoạt lại.",
                        "Nếu cần hỗ trợ, hãy liên hệ quản lý khách sạn của bạn.",
                    ),
                details = listOf(MailDetail("Khách sạn", hotel)),
                badge = "Bảo mật",
            ),
        )
    }
}
