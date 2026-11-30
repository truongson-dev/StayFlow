package com.diid.stayflow.agency

import com.diid.stayflow.agency.adapter.outbound.email.EmailAgencyMail
import com.diid.stayflow.agency.application.command.ChangeAgencyMemberStatusCommand
import com.diid.stayflow.agency.application.command.ChangeAgencyStatusCommand
import com.diid.stayflow.agency.application.command.CreateAgencyCommand
import com.diid.stayflow.agency.application.command.CreateAgencyMemberCommand
import com.diid.stayflow.agency.application.port.outbound.AgencyActor
import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.application.port.outbound.AgencyClients
import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.application.port.outbound.AgencyInbox
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.AgencyAccess
import com.diid.stayflow.agency.application.service.AgencyMemberHandover
import com.diid.stayflow.agency.application.service.AgencyTeamAccess
import com.diid.stayflow.agency.application.service.ChangeAgencyStatusService
import com.diid.stayflow.agency.application.service.CreateAgencyMemberService
import com.diid.stayflow.agency.application.service.CreateAgencyService
import com.diid.stayflow.agency.application.service.ManageAgencyMemberAccountService
import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.model.AgencyAccount
import com.diid.stayflow.agency.domain.model.AgencyMemberRole
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyOrganization
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyAssignmentRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import com.diid.stayflow.shared.testing.MailProbe
import com.diid.stayflow.shared.testing.anyValue
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/**
 * Who is mailed, and who is not, when Agency accounts are created and when an Agency or one of its members is disabled or
 * re-enabled. The real Agency sender runs on the capturing mailer, so a recipient here is an address that would get a mail.
 */
class AgencyAccountMailTest {
    private val probe = MailProbe()
    private val mail = EmailAgencyMail(probe.mailer, probe.notices)
    private val now = Instant.parse("2026-10-31T03:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val work =
        object : AgencyUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val access = mock(AgencyAccess::class.java)
    private val team = mock(AgencyTeamAccess::class.java)
    private val authorization = mock(AgencyAuthorization::class.java)
    private val credentials = mock(AgencyCredentials::class.java)
    private val workspace = mock(AgencyWorkspaceRepository::class.java)
    private val accounts = mock(AgencyAccountRepository::class.java)
    private val clients = mock(AgencyClients::class.java)
    private val inbox = mock(AgencyInbox::class.java)
    private val assignments = mock(AgencyAssignmentRepository::class.java)
    private val handover = mock(AgencyMemberHandover::class.java)
    private val password = "correct-password-123"

    private val organization =
        AgencyOrganization("org-1", "Đại lý A", true, now.minusSeconds(3600), now.minusSeconds(3600), "contact@agency.test")
    private val adminAccount = AgencyAccount.register("acc-admin", "admin@agency.test", "Quản trị", null, now.minusSeconds(3600))
    private val consultantAccount = AgencyAccount.register("acc-con", "consultant@agency.test", "Tư vấn", null, now.minusSeconds(3600))
    private val leftAccount = AgencyAccount.register("acc-left", "left@agency.test", "Đã nghỉ", null, now.minusSeconds(3600))
    private val adminMembership = AgencyMembership("m-admin", "org-1", "acc-admin", true, now.minusSeconds(3600))
    private val consultantMembership =
        AgencyMembership("m-con", "org-1", "acc-con", false, now.minusSeconds(3600), role = AgencyMemberRole.CONSULTANT)
    private val endedMembership = AgencyMembership("m-left", "org-1", "acc-left", false, now.minusSeconds(7200), now.minusSeconds(3600))

    private fun anyAccount(): AgencyAccount = anyValue(AgencyAccount::class.java)

    private fun creating() {
        `when`(accounts.findByEmail(anyValue())).thenReturn(null)
        `when`(accounts.create(anyAccount())).thenAnswer { it.arguments[0] }
    }

    private fun createAgency() = CreateAgencyService(work, access, accounts, clock, credentials, workspace, mail)

    private fun createMember(): CreateAgencyMemberService {
        `when`(team.manage("Member@Agency.Test", null)).thenReturn(AgencyActor("AGENCY", "acc-admin") to organization)
        return CreateAgencyMemberService(work, team, workspace, accounts, credentials, authorization, mail, clock)
    }

    private fun changeStatus(): ChangeAgencyStatusService {
        `when`(workspace.organization("org-1", true)).thenReturn(organization)
        `when`(workspace.roster("org-1")).thenReturn(listOf(adminMembership, consultantMembership, endedMembership))
        `when`(accounts.find("acc-admin", false)).thenReturn(adminAccount)
        `when`(accounts.find("acc-con", false)).thenReturn(consultantAccount)
        `when`(accounts.find("acc-left", false)).thenReturn(leftAccount)
        return ChangeAgencyStatusService(
            work,
            access,
            accounts,
            clock,
            credentials,
            clients,
            inbox,
            assignments,
            workspace,
            mail,
        )
    }

    private fun manageMember(): ManageAgencyMemberAccountService {
        `when`(team.manage()).thenReturn(AgencyActor("AGENCY", "acc-admin") to organization)
        `when`(workspace.roster("org-1")).thenReturn(listOf(adminMembership, consultantMembership))
        `when`(accounts.find("acc-admin", false)).thenReturn(adminAccount)
        `when`(accounts.save(anyAccount())).thenAnswer { it.arguments[0] }
        return ManageAgencyMemberAccountService(work, team, workspace, accounts, credentials, handover, mail, clock)
    }

    @Test
    fun `a new Agency mails its first administrator once and the mail never carries the password`() {
        creating()
        `when`(credentials.create(anyValue(), anyValue(), anyValue())).thenReturn(false)
        createAgency().execute(CreateAgencyCommand("Đại lý A", " Boss@Agency.Test ", null, password))
        assertEquals(listOf("boss@agency.test"), probe.recipients())
        assertFalse(probe.everything().contains(password))
    }

    @Test
    fun `an Agency whose email already has a login is told to use that password and still gets no password`() {
        creating()
        `when`(credentials.create(anyValue(), anyValue(), anyValue())).thenReturn(true)
        createAgency().execute(CreateAgencyCommand("Đại lý A", "boss@agency.test", null, password))
        assertEquals(listOf("boss@agency.test"), probe.recipients())
        assertTrue(probe.texts().single().contains("mật khẩu hiện có"))
        assertFalse(probe.everything().contains(password))
    }

    @Test
    fun `an Agency refused because its email is taken mails nobody`() {
        `when`(accounts.findByEmail(anyValue())).thenReturn(adminAccount)
        assertThrows(AgencyFailure::class.java) {
            createAgency().execute(CreateAgencyCommand("Đại lý B", "admin@agency.test", null, password))
        }
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `a new Agency member mails only that member, not the administrator who created them, and carries no password`() {
        creating()
        `when`(credentials.create(anyValue(), anyValue(), anyValue())).thenReturn(false)
        createMember().execute(CreateAgencyMemberCommand("Hồng", "Member@Agency.Test", password, "CONSULTANT"))
        assertEquals(listOf("member@agency.test"), probe.recipients())
        assertFalse(probe.everything().contains(password))
        assertTrue(probe.texts().single().contains("Tư vấn viên"))
    }

    @Test
    fun `an Agency member refused because the email is taken mails nobody`() {
        `when`(accounts.findByEmail(anyValue())).thenReturn(consultantAccount)
        assertThrows(AgencyFailure::class.java) {
            createMember().execute(CreateAgencyMemberCommand("Hồng", "Member@Agency.Test", password, "CONSULTANT"))
        }
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `disabling an Agency mails its contact and every active member once, and not a member who already left`() {
        changeStatus().execute(ChangeAgencyStatusCommand("org-1", false))
        assertEquals(listOf("contact@agency.test", "admin@agency.test", "consultant@agency.test"), probe.recipients())
        assertTrue(probe.subjects().all { it.contains("vô hiệu hóa") })
        verify(credentials).revoke("acc-admin")
        verify(credentials).revoke("acc-con")
    }

    @Test
    fun `re-enabling a disabled Agency mails the same people with the re-enabled words`() {
        val service = changeStatus()
        `when`(workspace.organization("org-1", true)).thenReturn(organization.changeStatus(false, now.minusSeconds(60)))
        service.execute(ChangeAgencyStatusCommand("org-1", true))
        assertEquals(listOf("contact@agency.test", "admin@agency.test", "consultant@agency.test"), probe.recipients())
        assertTrue(probe.subjects().all { it.contains("kích hoạt lại") })
    }

    @Test
    fun `repeating a disable of an Agency that is already disabled mails nobody`() {
        val service = changeStatus()
        `when`(workspace.organization("org-1", true)).thenReturn(organization.changeStatus(false, now.minusSeconds(60)))
        service.execute(ChangeAgencyStatusCommand("org-1", false))
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `a disable refused for lack of a receiving Agency mails nobody`() {
        val service = changeStatus()
        `when`(clients.count("org-1")).thenReturn(2L)
        assertThrows(AgencyFailure::class.java) { service.execute(ChangeAgencyStatusCommand("org-1", false)) }
        assertTrue(probe.messages.isEmpty())
        verify(access).manage(AgencyCapability.STATUS)
    }

    @Test
    fun `disabling one member mails that member only`() {
        val service = manageMember()
        `when`(accounts.find("acc-con", true)).thenReturn(consultantAccount)
        service.status(ChangeAgencyMemberStatusCommand("m-con", false, consultantAccount.updatedAt))
        assertEquals(listOf("consultant@agency.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("vô hiệu hóa"))
    }

    @Test
    fun `re-enabling one member mails that member only`() {
        val service = manageMember()
        val disabled = consultantAccount.changeStatus(false, now.minusSeconds(60))
        `when`(accounts.find("acc-con", true)).thenReturn(disabled)
        service.status(ChangeAgencyMemberStatusCommand("m-con", true, disabled.updatedAt))
        assertEquals(listOf("consultant@agency.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("kích hoạt lại"))
    }

    @Test
    fun `repeating the status a member already has mails nobody`() {
        val service = manageMember()
        `when`(accounts.find("acc-con", true)).thenReturn(consultantAccount)
        service.status(ChangeAgencyMemberStatusCommand("m-con", true, consultantAccount.updatedAt))
        assertTrue(probe.messages.isEmpty())
    }
}
