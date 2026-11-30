package com.diid.stayflow.subscription.adapter.outbound.email

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.shared.infrastructure.mail.MailSettings
import com.diid.stayflow.shared.infrastructure.mail.OutboundMail
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderAudience
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderContact
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderMail
import com.diid.stayflow.subscription.domain.model.SubscriptionReminderProperty
import org.springframework.web.util.HtmlUtils
import java.time.Instant

/**
 * Vietnamese HTML mail with a plain-text alternative, sent through the shared mailer after the claim commits.
 * The Console origin with its base path comes from [settings]: the Owner mail links to its plan page, an Agency mail to the
 * plans of the hotels it manages.
 */
class EmailSubscriptionReminderMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
    settings: MailSettings,
) : SubscriptionReminderMail {
    private val consoleRoot = settings.console.toString().trimEnd('/')

    override fun expiring(
        to: SubscriptionReminderContact,
        properties: List<SubscriptionReminderProperty>,
        expiresAt: Instant,
    ) {
        val greeting = to.name?.takeIf(String::isNotBlank)?.let { "Xin chào $it," } ?: "Xin chào,"
        val lines = properties.map { "${it.name}: hết hạn lúc ${it.localExpiry(expiresAt)}" }
        val page =
            consoleRoot +
                when (to.audience) {
                    SubscriptionReminderAudience.OWNER -> "/owner/subscriptions"
                    SubscriptionReminderAudience.AGENCY -> "/provider/subscriptions"
                }
        val nextStep =
            when (to.audience) {
                SubscriptionReminderAudience.OWNER -> "Vào Chọn gói để gửi yêu cầu gia hạn qua Agency."
                SubscriptionReminderAudience.AGENCY -> "Theo dõi yêu cầu gia hạn của chủ cơ sở."
            }
        val text =
            buildString {
                appendLine(greeting)
                appendLine()
                appendLine("Gói StayFlow của các cơ sở sau sẽ hết hạn sau chưa đầy 1 ngày:")
                lines.forEach { appendLine("- $it") }
                appendLine()
                appendLine(LOCK_NOTE)
                appendLine(nextStep)
                appendLine("$PAGE_LABEL: $page")
            }
        val link = """<p><a href="${HtmlUtils.htmlEscape(
            page,
        )}" target="_blank" rel="noopener">${HtmlUtils.htmlEscape(PAGE_LABEL)}</a></p>"""
        val html =
            """<p>${HtmlUtils.htmlEscape(greeting)}</p><p>Gói StayFlow của các cơ sở sau sẽ hết hạn sau chưa đầy 1 ngày:</p>""" +
                lines.joinToString("", "<ul>", "</ul>") { "<li>${HtmlUtils.htmlEscape(it)}</li>" } +
                "<p>${HtmlUtils.htmlEscape(LOCK_NOTE)}</p><p>${HtmlUtils.htmlEscape(nextStep)}</p>" +
                link
        mailer.send(OutboundMail(to.email, SUBJECT, text, html))
    }

    override fun locked(
        to: SubscriptionReminderContact,
        properties: List<SubscriptionReminderProperty>,
        expiredAt: Instant,
    ) {
        val owner = to.audience == SubscriptionReminderAudience.OWNER
        mailer.send(
            notices.compose(
                to = to.email,
                name = to.name,
                subject = "Gói StayFlow đã hết hạn",
                heading = "Gói StayFlow đã hết hạn",
                paragraphs =
                    listOf(
                        "Gói StayFlow của các cơ sở sau đã hết hạn nên mọi thao tác vận hành của cơ sở đang bị khóa cho đến khi gói được gia hạn.",
                        if (owner) "Vào Chọn gói để gửi yêu cầu gia hạn qua Agency." else "Theo dõi yêu cầu gia hạn của chủ cơ sở.",
                    ),
                details = properties.map { MailDetail(it.name, "Hết hạn lúc ${it.localExpiry(expiredAt)}") },
                actionLabel = PAGE_LABEL,
                consolePath = if (owner) "/owner/subscriptions" else "/provider/subscriptions",
            ),
        )
    }

    private companion object {
        const val SUBJECT = "Gói StayFlow sắp hết hạn"
        const val LOCK_NOTE = "Khi hết hạn, mọi thao tác vận hành của cơ sở sẽ bị khóa cho đến khi gói được gia hạn."
        const val PAGE_LABEL = "Xem gói StayFlow"
    }
}
