package com.diid.stayflow.authentication.adapter.outbound.email

import com.diid.stayflow.authentication.application.port.outbound.AccountSecurityMail
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailNotices

/** Vietnamese security notices, queued on the shared mailer so they leave only after the account change commits. */
class EmailAccountSecurityMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
) : AccountSecurityMail {
    override fun passwordChanged(
        email: String,
        name: String?,
    ) {
        mailer.send(
            notices.compose(
                to = email,
                name = name,
                subject = "Mật khẩu StayFlow của bạn đã được thay đổi",
                heading = "Mật khẩu đã được thay đổi",
                paragraphs =
                    listOf(
                        "Mật khẩu đăng nhập StayFlow của bạn vừa được đổi hoặc đặt lại, và mọi phiên đăng nhập cũ đã bị đăng xuất.",
                        "Nếu không phải bạn thực hiện, hãy dùng chức năng quên mật khẩu để đặt lại ngay và báo cho quản trị viên của bạn.",
                    ),
                badge = "Bảo mật",
            ),
        )
    }

    override fun loginEmailChanged(
        oldEmail: String,
        newEmail: String,
        name: String?,
    ) {
        mailer.send(
            listOf(
                compose(
                    oldEmail,
                    name,
                    "Email đăng nhập đã được đổi sang một địa chỉ khác",
                    "Từ nay tài khoản không còn đăng nhập bằng địa chỉ email này.",
                ),
                compose(
                    newEmail,
                    name,
                    "Email này là email đăng nhập StayFlow mới của bạn",
                    "Từ nay bạn đăng nhập tài khoản StayFlow bằng địa chỉ email này, với mật khẩu hiện tại.",
                ),
            ),
        )
    }

    override fun ownerAccountStatusChanged(
        email: String,
        name: String?,
        active: Boolean,
    ) {
        val heading = if (active) "Tài khoản của bạn đã được kích hoạt lại" else "Tài khoản của bạn đã bị vô hiệu hóa"
        mailer.send(
            notices.compose(
                to = email,
                name = name,
                subject = heading,
                heading = heading,
                paragraphs =
                    listOf(
                        if (active) {
                            "Quản trị viên StayFlow đã kích hoạt lại tài khoản Chủ khách sạn của bạn. Bạn có thể đăng nhập trở lại."
                        } else {
                            "Quản trị viên StayFlow đã vô hiệu hóa tài khoản Chủ khách sạn của bạn. Mọi phiên đăng nhập đã bị đăng xuất và bạn chưa thể đăng nhập cho đến khi được kích hoạt lại."
                        },
                        "Nếu cần hỗ trợ, hãy liên hệ đại lý quản lý khách sạn của bạn hoặc đội ngũ StayFlow.",
                    ),
                badge = "Bảo mật",
            ),
        )
    }

    private fun compose(
        to: String,
        name: String?,
        heading: String,
        body: String,
    ) = notices.compose(
        to = to,
        name = name,
        subject = heading,
        heading = heading,
        paragraphs = listOf(body, "Nếu không phải bạn thực hiện, hãy liên hệ ngay quản trị viên của bạn."),
        badge = "Bảo mật",
    )
}
