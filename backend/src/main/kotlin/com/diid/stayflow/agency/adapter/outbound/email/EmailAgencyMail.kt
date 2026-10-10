package com.diid.stayflow.agency.adapter.outbound.email

import com.diid.stayflow.agency.application.port.outbound.AgencyMail
import com.diid.stayflow.agency.application.port.outbound.AgencyMailContact
import com.diid.stayflow.agency.domain.model.AgencyMemberRole
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailNotices

/** Vietnamese Agency account notices, queued on the shared mailer so they leave only after the change commits. */
class EmailAgencyMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
) : AgencyMail {
    override fun accountCreated(
        to: AgencyMailContact,
        organization: String,
        role: AgencyMemberRole?,
        usesExistingLogin: Boolean,
    ) {
        val login =
            if (usesExistingLogin) {
                "Email này đã có tài khoản StayFlow, nên bạn đăng nhập bằng mật khẩu hiện có của email đó."
            } else {
                "Người tạo tài khoản đã đặt mật khẩu ban đầu cho bạn. Hãy đăng nhập bằng email này và đổi mật khẩu ngay lần đầu."
            }
        mailer.send(
            notices.compose(
                to = to.email,
                name = to.name,
                subject = "Tài khoản StayFlow của bạn đã được tạo",
                heading = "Tài khoản đại lý của bạn đã sẵn sàng",
                paragraphs = listOf("Bạn vừa được thêm vào đại lý $organization trên StayFlow.", login),
                details = listOfNotNull(MailDetail("Đại lý", organization), role?.let { MailDetail("Vai trò", it.label()) }),
                actionLabel = "Đăng nhập StayFlow",
                consolePath = "/provider/clients",
            ),
        )
    }

    override fun organizationStatusChanged(
        to: List<AgencyMailContact>,
        organization: String,
        active: Boolean,
    ) {
        mailer.send(to.distinctBy { it.email }.map { status(it, organization, active, "Đại lý $organization") })
    }

    override fun memberStatusChanged(
        to: AgencyMailContact,
        organization: String,
        active: Boolean,
    ) {
        mailer.send(status(to, organization, active, "Tài khoản của bạn tại đại lý $organization"))
    }

    private fun status(
        to: AgencyMailContact,
        organization: String,
        active: Boolean,
        subject: String,
    ) = notices.compose(
        to = to.email,
        name = to.name,
        subject = if (active) "$subject đã được kích hoạt lại" else "$subject đã bị vô hiệu hóa",
        heading = if (active) "Quyền đăng nhập đã được khôi phục" else "Quyền đăng nhập đã bị thu hồi",
        paragraphs =
            listOf(
                if (active) {
                    "Bạn có thể đăng nhập lại StayFlow với tư cách thành viên đại lý $organization."
                } else {
                    "Bạn không thể đăng nhập StayFlow với tư cách thành viên đại lý $organization cho đến khi được kích hoạt lại. Mọi phiên đăng nhập đã bị đăng xuất."
                },
                "Nếu cần hỗ trợ, hãy liên hệ quản trị viên đại lý của bạn hoặc đội ngũ StayFlow.",
            ),
        details = listOf(MailDetail("Đại lý", organization)),
        badge = "Bảo mật",
    )

    private fun AgencyMemberRole.label() =
        when (this) {
            AgencyMemberRole.ADMINISTRATOR -> "Quản trị viên"
            AgencyMemberRole.CONSULTANT -> "Tư vấn viên"
            AgencyMemberRole.CUSTOMER_CARE -> "Chăm sóc khách hàng"
        }
}
