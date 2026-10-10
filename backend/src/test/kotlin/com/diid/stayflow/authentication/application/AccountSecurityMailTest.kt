package com.diid.stayflow.authentication.application

import com.diid.stayflow.authentication.adapter.outbound.email.EmailAccountSecurityMail
import com.diid.stayflow.authentication.application.command.ChangeLoginEmailCommand
import com.diid.stayflow.authentication.application.command.ChangeOwnerAccountStatusCommand
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.result.AccountProvisioningException
import com.diid.stayflow.authentication.application.service.AuthenticationTransaction
import com.diid.stayflow.authentication.application.service.ChangeLoginEmailService
import com.diid.stayflow.authentication.application.service.ChangeOwnerAccountStatusService
import com.diid.stayflow.authentication.application.service.OwnerAccountAdministration
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.LoginIdentity
import com.diid.stayflow.authentication.domain.model.LoginIdentityLock
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.port.outbound.OwnerAccountStatusRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import com.diid.stayflow.shared.testing.MailProbe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/**
 * Who is mailed, and who is not, when an Admin disables or re-enables an Owner and when a login email moves. The real
 * account security sender runs on the capturing mailer, so a recipient here is an address that would get a mail.
 */
class AccountSecurityMailTest {
    private val probe = MailProbe()
    private val mail = EmailAccountSecurityMail(probe.mailer, probe.notices)
    private val now = Instant.parse("2026-10-31T03:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val work =
        AuthenticationTransaction(
            object : IdentityUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            },
        )
    private val access = mock(OwnerAccountAdministration::class.java)
    private val owners = mock(OwnerAccountStatusRepository::class.java)
    private val sessions = mock(RefreshSessionRepository::class.java)
    private val challenges = mock(OtpChallengeRepository::class.java)
    private val ownerSubject = Subject(SubjectType.OWNER, "owner-1", null)

    private fun owner(active: Boolean) = Account(ownerSubject, "owner@hotel.test", "hash", active, name = "An")

    private fun statusService(active: Boolean): ChangeOwnerAccountStatusService {
        `when`(access.owner("owner-1", true)).thenReturn(owner(active))
        return ChangeOwnerAccountStatusService(access, owners, sessions, challenges, mail, work, clock)
    }

    @Test
    fun `an Admin disabling an active Owner mails that Owner and signs them out`() {
        statusService(active = true).execute(ChangeOwnerAccountStatusCommand("owner-1", false))
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("vô hiệu hóa"))
        verify(sessions).revokeSubject(ownerSubject, now)
        ChallengePurpose.entries.forEach { verify(challenges).invalidate(ownerSubject, it, now) }
    }

    @Test
    fun `an Admin re-enabling a disabled Owner mails that Owner with the re-enabled words`() {
        statusService(active = false).execute(ChangeOwnerAccountStatusCommand("owner-1", true))
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
        assertTrue(probe.subjects().single().contains("kích hoạt lại"))
    }

    @Test
    fun `repeating the status an Owner already has mails nobody`() {
        statusService(active = false).execute(ChangeOwnerAccountStatusCommand("owner-1", false))
        statusService(active = true).execute(ChangeOwnerAccountStatusCommand("owner-1", true))
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `someone who is not an Admin changes nothing and mails nobody`() {
        val service = statusService(active = true)
        doThrow(IdentityAuthenticationException("AUTHENTICATION_FORBIDDEN")).`when`(access).requireAdmin()
        assertThrows(IdentityAuthenticationException::class.java) { service.execute(ChangeOwnerAccountStatusCommand("owner-1", false)) }
        assertTrue(probe.messages.isEmpty())
        verify(owners, never()).update("owner-1", false, now)
    }

    private val identities = mock(LoginIdentityRepository::class.java)
    private val policy = CredentialPolicy()
    private val staffSubject = Subject(SubjectType.STAFF, "staff-1", "hotel")
    private val current = LoginIdentity("login-1", "old@hotel.test", "hash:old")

    private fun emailService(): ChangeLoginEmailService {
        `when`(identities.lockAccounts(listOf(staffSubject), listOf("new@hotel.test"))).thenReturn(LoginIdentityLock.LOCKED)
        `when`(identities.findBySubject(staffSubject, true)).thenReturn(current)
        `when`(identities.subjects("login-1")).thenReturn(emptyList())
        return ChangeLoginEmailService(identities, policy, mail, work, clock)
    }

    @Test
    fun `moving a staff login email tells both the old and the new address once`() {
        emailService().execute(ChangeLoginEmailCommand("STAFF", "staff-1", "hotel", " New@Hotel.Test "))
        assertEquals(listOf("old@hotel.test", "new@hotel.test"), probe.recipients())
    }

    @Test
    fun `saving the login email a staff member already has mails nobody`() {
        `when`(identities.lockAccounts(listOf(staffSubject), listOf("old@hotel.test"))).thenReturn(LoginIdentityLock.LOCKED)
        `when`(identities.findBySubject(staffSubject, true)).thenReturn(current)
        ChangeLoginEmailService(identities, policy, mail, work, clock)
            .execute(ChangeLoginEmailCommand("STAFF", "staff-1", "hotel", "OLD@hotel.test"))
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `a login email change refused because the account state changed mails nobody`() {
        `when`(identities.lockAccounts(listOf(staffSubject), listOf("new@hotel.test"))).thenReturn(LoginIdentityLock.STATE_CHANGED)
        val failure =
            assertThrows(AccountProvisioningException::class.java) {
                ChangeLoginEmailService(identities, policy, mail, work, clock)
                    .execute(ChangeLoginEmailCommand("STAFF", "staff-1", "hotel", "new@hotel.test"))
            }
        assertEquals("INVALID_INPUT", failure.code)
        assertTrue(probe.messages.isEmpty())
    }
}
