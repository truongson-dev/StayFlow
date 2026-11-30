package com.diid.stayflow.staff.adapter.outbound.email

import com.diid.stayflow.shared.testing.MailProbe
import com.diid.stayflow.staff.application.port.outbound.StaffMailContact
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EmailStaffMailTest {
    private val probe = MailProbe()
    private val mail = EmailStaffMail(probe.mailer, probe.notices)
    private val staff = StaffMailContact("Cường", "staff@hotel.test")

    @Test
    fun `a new account tells the staff member the hotel and carries no password`() {
        mail.accountCreated(staff, "Sông Hàn", usesExistingLogin = false)
        assertEquals(listOf("staff@hotel.test"), probe.recipients())
        val text = probe.texts().single()
        assertTrue(text.contains("Sông Hàn"))
        assertFalse(text.contains("Mật khẩu:", ignoreCase = true))
    }

    @Test
    fun `deactivation reaches the staff member`() {
        mail.accountDeactivated(staff, "Sông Hàn")
        assertEquals(listOf("staff@hotel.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("vô hiệu hóa"))
    }
}
