package com.diid.stayflow.staff

import com.diid.stayflow.shared.testing.MailProbe
import com.diid.stayflow.shared.testing.anyValue
import com.diid.stayflow.staff.adapter.outbound.email.EmailStaffMail
import com.diid.stayflow.staff.application.command.ChangeStaffStatusCommand
import com.diid.stayflow.staff.application.command.CreateStaffCommand
import com.diid.stayflow.staff.application.port.outbound.InitialStaffAccess
import com.diid.stayflow.staff.application.port.outbound.StaffAccommodation
import com.diid.stayflow.staff.application.port.outbound.StaffAccommodationContext
import com.diid.stayflow.staff.application.port.outbound.StaffActionVerification
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.application.port.outbound.StaffAudit
import com.diid.stayflow.staff.application.port.outbound.StaffAuthorization
import com.diid.stayflow.staff.application.port.outbound.StaffCapacity
import com.diid.stayflow.staff.application.port.outbound.StaffCredentials
import com.diid.stayflow.staff.application.port.outbound.StaffIdentity
import com.diid.stayflow.staff.application.port.outbound.StaffSessions
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.service.ChangeStaffStatusService
import com.diid.stayflow.staff.application.service.CreateStaffService
import com.diid.stayflow.staff.application.service.StaffAccess
import com.diid.stayflow.staff.application.service.StaffCreateMaterial
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.model.StaffProfile
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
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
 * Who is mailed, and who is not, when a staff account is created and when it is deactivated or reactivated. The real Staff
 * sender runs on the capturing mailer, so a recipient here is an address that would get a mail.
 */
class StaffAccountMailTest {
    private val probe = MailProbe()
    private val mail = EmailStaffMail(probe.mailer, probe.notices)
    private val now = Instant.parse("2026-10-31T03:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val password = "correct-password-123"
    private var actor = StaffActor("OWNER", "owner-1", null)
    private val work =
        object : StaffUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val identity =
        object : StaffIdentity {
            override fun current() = actor

            override fun prepareLocks(
                actors: List<StaffActor>,
                emails: List<String>,
            ) = Unit

            override fun lock(actor: StaffActor) = true
        }
    private val authorization = mock(StaffAuthorization::class.java)
    private val access =
        StaffAccess(
            identity,
            authorization,
            StaffAccommodation { if (it == "hotel") StaffAccommodationContext("hotel", "owner-1", "Sông Hàn", true) else null },
        )
    private val credentials = mock(StaffCredentials::class.java)
    private val verification = mock(StaffActionVerification::class.java)
    private val profiles = mock(StaffProfileRepository::class.java)
    private val sessions = mock(StaffSessions::class.java)
    private val audit = mock(StaffAudit::class.java)
    private val capacity = mock(StaffCapacity::class.java)

    private val active = StaffProfile.register("staff-1", "hotel", "cuong@hotel.test", "Cường", null, now.minusSeconds(3600))
    private val inactive = active.changeStatus(false, now.minusSeconds(60))

    private fun creating(roleCode: String = "receptionist"): CreateStaffService {
        `when`(authorization.preview("hotel", roleCode)).thenReturn(InitialStaffAccess(setOf(roleCode), emptySet(), "snapshot"))
        `when`(profiles.findByEmail("cuong@hotel.test", false)).thenReturn(null)
        `when`(profiles.save(anyValue(StaffProfile::class.java))).thenAnswer { it.arguments[0] }
        return CreateStaffService(
            work,
            access,
            authorization,
            credentials,
            verification,
            profiles,
            StaffCreateMaterial(),
            clock,
            audit,
            capacity,
            mail,
        )
    }

    private fun create(roleCode: String = "receptionist") =
        CreateStaffCommand("hotel", " Cuong@Hotel.Test ", "Cường", null, password, roleCode)

    private fun changing(target: StaffProfile): ChangeStaffStatusService {
        `when`(profiles.find("hotel", "staff-1", true)).thenReturn(target)
        `when`(profiles.save(anyValue(StaffProfile::class.java))).thenAnswer { it.arguments[0] }
        return ChangeStaffStatusService(work, access, profiles, sessions, clock, audit, capacity, mail)
    }

    @Test
    fun `a new staff account mails only that staff member, names the hotel and carries no password`() {
        val service = creating()
        `when`(credentials.create(anyValue(), anyValue(), anyValue(), anyValue())).thenReturn(false)
        service.execute(create())
        assertEquals(listOf("cuong@hotel.test"), probe.recipients())
        assertTrue(probe.texts().single().contains("Sông Hàn"))
        assertFalse(probe.everything().contains(password))
    }

    @Test
    fun `a staff account on an email that already has a login is told to use that password and still gets none`() {
        val service = creating()
        `when`(credentials.create(anyValue(), anyValue(), anyValue(), anyValue())).thenReturn(true)
        service.execute(create())
        assertEquals(listOf("cuong@hotel.test"), probe.recipients())
        assertTrue(probe.texts().single().contains("mật khẩu hiện có"))
        assertFalse(probe.everything().contains(password))
    }

    @Test
    fun `a staff account refused because the email is taken mails nobody`() {
        val service = creating()
        `when`(profiles.findByEmail("cuong@hotel.test", false)).thenReturn(active)
        assertThrows(StaffFailure::class.java) { service.execute(create()) }
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `a manager account whose action verification fails mails nobody`() {
        val service = creating("manager")
        assertThrows(StaffFailure::class.java) { service.execute(create("manager")) }
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `an Owner deactivating a staff member mails that member`() {
        changing(active).execute(ChangeStaffStatusCommand("hotel", "staff-1", false))
        assertEquals(listOf("cuong@hotel.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("vô hiệu hóa"))
        assertTrue(probe.texts().single().contains("Sông Hàn"))
    }

    @Test
    fun `a staff member deactivating their own account is not mailed but is still signed out`() {
        actor = StaffActor("STAFF", "staff-1", "hotel")
        changing(active).execute(ChangeStaffStatusCommand("hotel", "staff-1", false))
        assertTrue(probe.messages.isEmpty())
        verify(sessions).revoke("staff-1", "hotel", now)
    }

    @Test
    fun `another staff member deactivating a colleague mails the colleague`() {
        actor = StaffActor("STAFF", "manager-1", "hotel")
        changing(active).execute(ChangeStaffStatusCommand("hotel", "staff-1", false))
        assertEquals(listOf("cuong@hotel.test"), probe.recipients())
    }

    @Test
    fun `reactivating a staff member is not mailed`() {
        changing(inactive).execute(ChangeStaffStatusCommand("hotel", "staff-1", true))
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `deactivating a member who is already inactive mails nobody`() {
        changing(inactive).execute(ChangeStaffStatusCommand("hotel", "staff-1", false))
        assertTrue(probe.messages.isEmpty())
    }
}
