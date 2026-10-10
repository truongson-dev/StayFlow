package com.diid.stayflow.agency.adapter.outbound.email

import com.diid.stayflow.agency.application.port.outbound.AgencyMailContact
import com.diid.stayflow.agency.domain.model.AgencyMemberRole
import com.diid.stayflow.shared.testing.MailProbe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EmailAgencyMailTest {
    private val probe = MailProbe()
    private val mail = EmailAgencyMail(probe.mailer, probe.notices)
    private val admin = AgencyMailContact("An", "admin@agency.test")
    private val member = AgencyMailContact("Bình", "member@agency.test")

    @Test
    fun `a new account is told it exists and the mail never carries a password`() {
        mail.accountCreated(member, "Đại lý A", AgencyMemberRole.CONSULTANT, usesExistingLogin = false)
        assertEquals(listOf("member@agency.test"), probe.recipients())
        val text = probe.texts().single()
        assertTrue(text.contains("Đại lý A"))
        assertFalse(text.contains("Mật khẩu:", ignoreCase = true))
    }

    @Test
    fun `disabling the whole Agency mails each distinct person once`() {
        mail.organizationStatusChanged(listOf(admin, member, admin), "Đại lý A", active = false)
        assertEquals(listOf("admin@agency.test", "member@agency.test"), probe.recipients())
        assertTrue(probe.subjects().all { it.contains("vô hiệu hóa") })
    }

    @Test
    fun `re-enabling one member mails that member only`() {
        mail.memberStatusChanged(member, "Đại lý A", active = true)
        assertEquals(listOf("member@agency.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("kích hoạt lại"))
    }
}
