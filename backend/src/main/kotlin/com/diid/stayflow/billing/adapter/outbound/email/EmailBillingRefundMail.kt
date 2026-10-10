package com.diid.stayflow.billing.adapter.outbound.email

import com.diid.stayflow.billing.application.port.outbound.BillingGuestContact
import com.diid.stayflow.billing.application.port.outbound.BillingRefundMail
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import java.text.NumberFormat
import java.util.Locale

/** Vietnamese refund notice to the guest, queued on the shared mailer so it leaves only after the refund commits. */
class EmailBillingRefundMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
) : BillingRefundMail {
    override fun refunded(
        to: BillingGuestContact,
        amount: Long,
    ) {
        val money = NumberFormat.getIntegerInstance(Locale.forLanguageTag("vi-VN")).format(amount) + " đ"
        mailer.send(
            notices.compose(
                to = to.email,
                name = to.name,
                subject = "${to.hotel} đã hoàn tiền cho đặt phòng ${to.bookingCode}",
                heading = "Bạn đã được hoàn tiền",
                paragraphs = listOf("${to.hotel} vừa hoàn $money cho đặt phòng ${to.bookingCode} của bạn."),
                details =
                    listOf(
                        MailDetail("Khách sạn", to.hotel),
                        MailDetail("Mã đặt phòng", to.bookingCode),
                        MailDetail("Số tiền hoàn", money),
                    ),
            ),
        )
    }
}
