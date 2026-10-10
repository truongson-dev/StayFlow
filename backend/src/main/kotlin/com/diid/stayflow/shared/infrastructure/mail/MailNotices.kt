package com.diid.stayflow.shared.infrastructure.mail

/**
 * Composes a short Vietnamese notice in the shared StayFlow layout, so every account and access mail reads and looks alike.
 * A context supplies only its words; the sender, links, footer and signature live here once. [consolePath] is a path under
 * the Console origin, such as `/owner/subscriptions`, and is the target of the single button; `/admin/...` paths open on
 * the admin console origin ([MailSettings.consoleFor]).
 */
class MailNotices(
    private val settings: MailSettings,
    private val layout: MailLayout,
) {
    private val website = settings.website.toString().trimEnd('/') + "/"

    fun compose(
        to: String,
        name: String?,
        subject: String,
        heading: String,
        paragraphs: List<String>,
        details: List<MailDetail> = emptyList(),
        actionLabel: String? = null,
        consolePath: String? = null,
        note: String? = null,
        badge: String = "Thông báo",
    ): OutboundMail {
        val greeting = name?.takeIf(String::isNotBlank)?.let { "Xin chào $it," } ?: "Xin chào,"
        val rendered =
            layout.render(
                MailContent(
                    language = "vi",
                    subject = subject,
                    preheader = paragraphs.firstOrNull() ?: heading,
                    tagline = "Vận hành khách sạn",
                    badge = badge,
                    heading = heading,
                    paragraphs = listOf(greeting) + paragraphs,
                    steps = emptyList(),
                    reached = 0,
                    section = "Chi tiết",
                    details = details,
                    action =
                        if (actionLabel != null &&
                            consolePath != null
                        ) {
                            actionLabel to settings.consoleFor(consolePath).toString().trimEnd('/') + consolePath
                        } else {
                            null
                        },
                    note = note,
                    signature = listOf("Trân trọng,", "Đội ngũ StayFlow"),
                    footer =
                        MailFooter(
                            notices = listOf(AUTOMATIC),
                            website = "Website StayFlow" to website,
                            privacy = "Chính sách bảo mật" to website + "chinh-sach-bao-mat",
                        ),
                ),
            )
        return OutboundMail(to, rendered.subject, rendered.text, rendered.html)
    }

    private companion object {
        const val AUTOMATIC = "Đây là email được gửi tự động từ hệ thống StayFlow. Vui lòng không phản hồi trực tiếp email này."
    }
}
