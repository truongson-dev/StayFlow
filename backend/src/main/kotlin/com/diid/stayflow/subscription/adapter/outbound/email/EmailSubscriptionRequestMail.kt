package com.diid.stayflow.subscription.adapter.outbound.email

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestMail
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestNotice
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestRecipient
import com.diid.stayflow.subscription.domain.model.SubscriptionParty
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestEvent

/** Vietnamese notice of one step of a subscription request, sent through the shared mailer after the step commits. */
class EmailSubscriptionRequestMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
) : SubscriptionRequestMail {
    override fun announce(
        to: SubscriptionRequestRecipient,
        notice: SubscriptionRequestNotice,
    ) {
        val (heading, body) = words(to.party, notice)
        mailer.send(
            notices.compose(
                to = to.email,
                name = to.name,
                subject = heading,
                heading = heading,
                paragraphs = listOf(body),
                details =
                    listOfNotNull(
                        MailDetail("Gói", notice.planName),
                        MailDetail("Thời hạn", "${notice.months} tháng"),
                        MailDetail("Cơ sở", notice.propertyNames.joinToString("\n")),
                        notice.reason?.let { MailDetail("Lý do", it) },
                    ),
                actionLabel = "Xem yêu cầu",
                consolePath =
                    when (to.party) {
                        SubscriptionParty.OWNER -> "/owner/subscriptions"
                        SubscriptionParty.AGENCY -> "/provider/subscriptions"
                        SubscriptionParty.ADMIN -> "/admin/subscriptions"
                    },
            ),
        )
    }

    private fun words(
        party: SubscriptionParty,
        notice: SubscriptionRequestNotice,
    ): Pair<String, String> =
        when (notice.event) {
            SubscriptionRequestEvent.SUBMITTED -> {
                "Có yêu cầu gói StayFlow mới" to
                    "Chủ cơ sở vừa gửi yêu cầu gói StayFlow. Vui lòng xác nhận thanh toán rồi chuyển yêu cầu lên StayFlow hoặc từ chối."
            }

            SubscriptionRequestEvent.FORWARDED -> {
                "Agency đã chuyển yêu cầu gói StayFlow" to
                    "Một Agency đã chuyển yêu cầu gói StayFlow đang chờ bạn kích hoạt hoặc từ chối."
            }

            SubscriptionRequestEvent.REJECTED -> {
                "Yêu cầu gói StayFlow đã bị từ chối" to
                    if (party == SubscriptionParty.OWNER) {
                        "Yêu cầu gói StayFlow của bạn đã bị từ chối. Bạn có thể gửi lại yêu cầu mới sau khi xem lý do."
                    } else {
                        "StayFlow đã từ chối yêu cầu gói StayFlow mà bạn đã chuyển lên."
                    }
            }

            SubscriptionRequestEvent.ACTIVATED -> {
                "Gói StayFlow đã được kích hoạt" to
                    if (party == SubscriptionParty.OWNER) {
                        "Yêu cầu gói StayFlow của bạn đã được kích hoạt. Các cơ sở dưới đây dùng gói mới ngay bây giờ."
                    } else {
                        "Yêu cầu gói StayFlow của chủ cơ sở đã được kích hoạt cho các cơ sở dưới đây."
                    }
            }

            SubscriptionRequestEvent.CANCELLED -> {
                "Chủ cơ sở đã hủy yêu cầu gói StayFlow" to
                    "Chủ cơ sở đã rút yêu cầu gói StayFlow trước khi bạn chuyển lên StayFlow, nên không cần xử lý thêm."
            }
        }
}
