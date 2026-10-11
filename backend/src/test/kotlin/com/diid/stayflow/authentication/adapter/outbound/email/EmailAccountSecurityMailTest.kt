package com.diid.stayflow.authentication.adapter.outbound.email

import com.diid.stayflow.shared.testing.MailProbe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EmailAccountSecurityMailTest {
    private val probe = MailProbe()
    private val mail = EmailAccountSecurityMail(probe.mailer, probe.notices)

    @Test
    fun `a password change goes to the account's own address and never carries a password`() {
        mail.passwordChanged("owner@hotel.test", "An")
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("Mật khẩu"))
        assertFalse(probe.texts().single().contains("mật khẩu mới là", ignoreCase = true))
    }

    @Test
    fun `a login email change tells both the old and the new address`() {
        mail.loginEmailChanged("old@hotel.test", "new@hotel.test", "An")
        assertEquals(listOf("old@hotel.test", "new@hotel.test"), probe.recipients())
    }

    @Test
    fun `disabling and re-enabling an Owner reaches that Owner with the matching words`() {
        mail.ownerAccountStatusChanged("owner@hotel.test", "An", active = false)
        mail.ownerAccountStatusChanged("owner@hotel.test", "An", active = true)
        assertEquals(listOf("owner@hotel.test", "owner@hotel.test"), probe.recipients())
        assertTrue(probe.subjects()[0].contains("vô hiệu hóa"))
        assertTrue(probe.subjects()[1].contains("kích hoạt lại"))
    }
}
