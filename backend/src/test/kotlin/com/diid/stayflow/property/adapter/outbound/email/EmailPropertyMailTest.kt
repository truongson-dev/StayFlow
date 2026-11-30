package com.diid.stayflow.property.adapter.outbound.email

import com.diid.stayflow.property.application.port.outbound.PropertyMailContact
import com.diid.stayflow.shared.testing.MailProbe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class EmailPropertyMailTest {
    private val probe = MailProbe()
    private val mail = EmailPropertyMail(probe.mailer, probe.notices)
    private val owner = PropertyMailContact("An", "owner@hotel.test")
    private val agency = PropertyMailContact("Đại lý A", "agency@agency.test")

    @Test
    fun `a hotel opened for a new Owner tells the Owner the trial end in the hotel's time zone and no password`() {
        mail.hotelOpenedForNewOwner(owner, "Sông Hàn", "Asia/Ho_Chi_Minh", agency, false, Instant.parse("2026-11-14T17:05:00Z"))
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
        val text = probe.texts().single()
        assertTrue(text.contains("00:05 ngày 15/11/2026"))
        assertFalse(text.contains("Mật khẩu:", ignoreCase = true))
    }

    @Test
    fun `suspension mails the side it is addressed to with that side's console page`() {
        mail.availabilityChanged(owner, forOwner = true, hotel = "Sông Hàn", suspended = true)
        mail.availabilityChanged(agency, forOwner = false, hotel = "Sông Hàn", suspended = false)
        assertEquals(listOf("owner@hotel.test", "agency@agency.test"), probe.recipients())
        assertTrue(probe.texts()[0].contains("/owner/settings"))
        assertTrue(probe.texts()[1].contains("/provider/clients"))
    }

    @Test
    fun `moving hotels tells the Owner and the receiving Agency`() {
        mail.hotelsMovedForOwner(owner, listOf("Sông Hàn"), agency)
        mail.hotelsReceived(agency, listOf("Sông Hàn", "Biển Xanh"))
        assertEquals(listOf("owner@hotel.test", "agency@agency.test"), probe.recipients())
        assertTrue(probe.subjects()[1].contains("2 khách sạn"))
    }
}
