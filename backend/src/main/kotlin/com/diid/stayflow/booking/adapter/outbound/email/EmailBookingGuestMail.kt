package com.diid.stayflow.booking.adapter.outbound.email

import com.diid.stayflow.booking.application.port.outbound.BookingGuestContact
import com.diid.stayflow.booking.application.port.outbound.BookingGuestMail
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** Vietnamese booking notice to the guest, queued on the shared mailer so it leaves only after the booking change commits. */
class EmailBookingGuestMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
) : BookingGuestMail {
    override fun confirmed(
        to: BookingGuestContact,
        booking: Booking,
        zone: ZoneId,
    ) = send(
        to,
        booking,
        zone,
        "Xác nhận đặt phòng ${booking.code} tại ${to.hotel}",
        "Đặt phòng của bạn đã được xác nhận",
        "${to.hotel} xin xác nhận đặt phòng ${booking.code} của bạn. Chúng tôi rất mong được đón tiếp bạn.",
    )

    override fun cancelled(
        to: BookingGuestContact,
        booking: Booking,
        zone: ZoneId,
    ) = send(
        to,
        booking,
        zone,
        "Đặt phòng ${booking.code} tại ${to.hotel} đã được hủy",
        "Đặt phòng của bạn đã được hủy",
        "${to.hotel} xin thông báo đặt phòng ${booking.code} của bạn đã được hủy. Nếu có thắc mắc, bạn vui lòng liên hệ khách sạn.",
    )

    private fun send(
        to: BookingGuestContact,
        booking: Booking,
        zone: ZoneId,
        subject: String,
        heading: String,
        body: String,
    ) = mailer.send(
        notices.compose(
            to = to.email,
            name = to.name,
            subject = subject,
            heading = heading,
            paragraphs = listOf(body),
            details =
                listOf(
                    MailDetail("Khách sạn", to.hotel),
                    MailDetail("Mã đặt phòng", booking.code),
                    MailDetail("Nhận phòng", DATE.format(booking.checkInAt.atZone(zone))),
                    MailDetail("Trả phòng", DATE.format(booking.checkOutAt.atZone(zone))),
                ),
        ),
    )

    private companion object {
        val DATE: DateTimeFormatter = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")
    }
}
