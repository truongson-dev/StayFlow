package com.diid.stayflow.einvoice.adapter.outbound.email

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFailureMail
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceOwnerContact
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import java.text.NumberFormat
import java.util.Locale

/** Vietnamese failed-invoice notice, queued on the shared mailer so it leaves only after the status change commits. */
class EmailEinvoiceFailureMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
) : EinvoiceFailureMail {
    override fun failed(
        to: EinvoiceOwnerContact,
        invoiceCode: String,
        buyer: String,
        total: Long,
    ) {
        mailer.send(
            notices.compose(
                to = to.email,
                name = to.name,
                subject = "Hóa đơn điện tử $invoiceCode phát hành không thành công",
                heading = "Hóa đơn điện tử chưa phát hành được",
                paragraphs =
                    listOf(
                        "Hóa đơn điện tử $invoiceCode của khách sạn ${to.hotel} chưa được phát hành.",
                        "Lễ tân có thể mở hóa đơn trong StayFlow để kiểm tra lại và phát hành lại hoặc hủy.",
                    ),
                details =
                    listOf(
                        MailDetail("Khách sạn", to.hotel),
                        MailDetail("Hóa đơn", invoiceCode),
                        MailDetail("Người mua", buyer),
                        MailDetail("Tổng tiền", NumberFormat.getIntegerInstance(Locale.forLanguageTag("vi-VN")).format(total) + " đ"),
                    ),
                actionLabel = "Xem hóa đơn",
                consolePath = "/hotel/einvoices",
            ),
        )
    }
}
