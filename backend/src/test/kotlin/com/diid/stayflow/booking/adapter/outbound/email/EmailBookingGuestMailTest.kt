package com.diid.stayflow.booking.adapter.outbound.email

import com.diid.stayflow.booking.application.port.outbound.BookingGuestContact
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.shared.testing.MailProbe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.time.ZoneId

@Tag("integration")
class EmailBookingGuestMailTest {
    private val probe = MailProbe()
    private val mail = EmailBookingGuestMail(probe.mailer, probe.notices)
    private val guest = BookingGuestContact("Dũng", "guest@mail.test", "Sông Hàn")
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private val booking: Booking =
        mock(Booking::class.java).also {
            `when`(it.code).thenReturn("BK26-0001")
            // 17:05 UTC is 00:05 the next day in Vietnam.
            `when`(it.checkInAt).thenReturn(Instant.parse("2026-11-14T17:05:00Z"))
            `when`(it.checkOutAt).thenReturn(Instant.parse("2026-11-16T05:00:00Z"))
        }

    @Test
    fun `a confirmation reaches the guest with the stay dates in the hotel's zone`() {
        mail.confirmed(guest, booking, zone)
        assertEquals(listOf("guest@mail.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("BK26-0001"))
        assertTrue(probe.texts().single().contains("15/11/2026 00:05"))
    }

    @Test
    fun `a cancellation reaches the guest and says so`() {
        mail.cancelled(guest, booking, zone)
        assertEquals(listOf("guest@mail.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("hủy"))
    }

    private val transaction =
        TransactionTemplate(DataSourceTransactionManager(DriverManagerDataSource("jdbc:h2:mem:booking-mail;DB_CLOSE_DELAY=-1", "sa", "")))

    @Test
    fun `a rolled back transaction sends no mail and a committed one sends it after commit`() {
        transaction.executeWithoutResult { status ->
            mail.confirmed(guest, booking, zone)
            assertTrue(probe.messages.isEmpty())
            status.setRollbackOnly()
        }
        assertTrue(probe.messages.isEmpty())
        transaction.executeWithoutResult { mail.confirmed(guest, booking, zone) }
        assertEquals(listOf("guest@mail.test"), probe.recipients())
    }
}
