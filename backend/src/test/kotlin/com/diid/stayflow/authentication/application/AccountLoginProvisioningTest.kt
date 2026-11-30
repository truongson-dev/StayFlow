package com.diid.stayflow.authentication.application

import com.diid.stayflow.authentication.application.command.CreateAgencyCredentialCommand
import com.diid.stayflow.authentication.application.command.CreateOwnerAccountCommand
import com.diid.stayflow.authentication.application.command.CreateStaffCredentialCommand
import com.diid.stayflow.authentication.application.port.outbound.AccountSecurityMail
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.StaffIdentityProfile
import com.diid.stayflow.authentication.application.port.outbound.StaffIdentityProfiles
import com.diid.stayflow.authentication.application.result.AccountProvisioningException
import com.diid.stayflow.authentication.application.result.StaffCredentialException
import com.diid.stayflow.authentication.application.service.AuthenticationTransaction
import com.diid.stayflow.authentication.application.service.CreateAgencyCredentialService
import com.diid.stayflow.authentication.application.service.CreateOwnerAccountService
import com.diid.stayflow.authentication.application.service.CreateStaffCredentialService
import com.diid.stayflow.authentication.application.service.LoginIdentityProvisioning
import com.diid.stayflow.authentication.domain.model.LoginIdentity
import com.diid.stayflow.authentication.domain.model.LoginIdentityLock
import com.diid.stayflow.authentication.domain.model.OwnerRegistration
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.port.outbound.OwnerRegistrationRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/**
 * Creating an account for an email that already signs in links it to that login: the typed password is ignored and the
 * password a person already has is never replaced. A new email opens a login with the typed password.
 */
class AccountLoginProvisioningTest {
    private val now = Instant.parse("2026-10-30T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val policy = CredentialPolicy()
    private val identities = Identities()
    private val hasher = Hasher()
    private val provisioning = LoginIdentityProvisioning(identities, hasher)
    private val work = AuthenticationTransaction(Direct)
    private val notices = mutableListOf<String>()
    private val securityMail =
        object : AccountSecurityMail {
            override fun passwordChanged(
                email: String,
                name: String?,
            ) = Unit

            override fun loginEmailChanged(
                oldEmail: String,
                newEmail: String,
                name: String?,
            ) {
                notices += "$oldEmail>$newEmail"
            }

            override fun ownerAccountStatusChanged(
                email: String,
                name: String?,
                active: Boolean,
            ) = Unit
        }

    @Test
    fun `a new email opens a login with the typed password after taking the email lock`() {
        val login = provisioning.attach("new@example.test", "typed-password-1", now)

        assertFalse(login.usesExistingLogin)
        assertEquals(listOf("lock", "find", "create"), identities.calls)
        assertEquals("hash:typed-password-1", identities.rows.getValue("new@example.test").passwordHash)
        assertEquals(login.identityId, identities.rows.getValue("new@example.test").id)
    }

    @Test
    fun `an email that already signs in keeps its identity and its password`() {
        val existing = identities.open("known@example.test", "hash:original")

        val login = provisioning.attach("known@example.test", "typed-password-1", now)

        assertTrue(login.usesExistingLogin)
        assertEquals(existing.id, login.identityId)
        assertEquals(listOf("lock", "find"), identities.calls)
        assertEquals(existing, identities.rows.getValue("known@example.test"))
        assertEquals(emptyList<String>(), hasher.hashed)
    }

    @Test
    fun `an Owner created for a known email links to its login and ignores the typed password`() {
        val existing = identities.open("known@example.test", "hash:original")
        val registrations = Registrations()

        val command = CreateOwnerAccountCommand("Owner", " Known@Example.test ", null, "typed-password-1")

        val created = ownerService(registrations).execute(command)

        assertTrue(created.login.usesExistingLogin)
        assertEquals(created.id, registrations.created.single().id)
        assertEquals(existing.id, registrations.created.single().loginIdentityId)
        assertEquals("hash:original", identities.rows.getValue("known@example.test").passwordHash)
        assertEquals(emptyList<String>(), hasher.hashed)
    }

    @Test
    fun `an Owner created for a new email gets a login of its own`() {
        val registrations = Registrations()

        val command = CreateOwnerAccountCommand("Owner", "new@example.test", "0901", "typed-password-1")

        val created = ownerService(registrations).execute(command)

        assertFalse(created.login.usesExistingLogin)
        assertEquals(identities.rows.getValue("new@example.test").id, registrations.created.single().loginIdentityId)
        assertEquals(listOf("typed-password-1"), hasher.hashed)
    }

    @Test
    fun `a typed password that breaks the rules is still refused when the email already signs in`() {
        identities.open("known@example.test", "hash:original")

        val failure =
            assertThrows(AccountProvisioningException::class.java) {
                ownerService(Registrations()).execute(CreateOwnerAccountCommand("Owner", "known@example.test", null, "short"))
            }

        assertEquals("INVALID_INPUT", failure.code)
        assertEquals("hash:original", identities.rows.getValue("known@example.test").passwordHash)
    }

    @Test
    fun `a Staff account created for a known email links to its login`() {
        val existing = identities.open("known@example.test", "hash:original")

        val created = staffService().execute(CreateStaffCredentialCommand("staff-1", "hotel-1", "typed-password-1", now))

        assertTrue(created.usesExistingLogin)
        assertEquals(listOf(existing.id to Subject(SubjectType.STAFF, "staff-1", "hotel-1")), identities.links)
        assertEquals("hash:original", identities.rows.getValue("known@example.test").passwordHash)
        assertEquals(emptyList<String>(), hasher.hashed)
    }

    @Test
    fun `a Staff account created for a new email opens its login`() {
        identities.rows.clear()

        val created =
            staffService(
                "fresh@example.test",
            ).execute(CreateStaffCredentialCommand("staff-1", "hotel-1", "typed-password-1", now))

        assertFalse(created.usesExistingLogin)
        assertEquals("hash:typed-password-1", identities.rows.getValue("fresh@example.test").passwordHash)
        assertEquals(Subject(SubjectType.STAFF, "staff-1", "hotel-1"), identities.links.single().second)
    }

    @Test
    fun `a Staff password that breaks the rules is refused before the login is touched`() {
        identities.open("known@example.test", "hash:original")

        val failure =
            assertThrows(StaffCredentialException::class.java) {
                staffService().execute(CreateStaffCredentialCommand("staff-1", "hotel-1", "short", now))
            }

        assertEquals("INVALID_PASSWORD", failure.code)
        assertEquals(emptyList<String>(), identities.calls)
    }

    @Test
    fun `an Agency account created for a known email links to its login`() {
        val existing = identities.open("known@example.test", "hash:original")

        val created = agencyService().execute(CreateAgencyCredentialCommand("agency-1", "KNOWN@example.test", "typed-password-1"))

        assertTrue(created.usesExistingLogin)
        assertEquals(listOf(existing.id to Subject(SubjectType.AGENCY, "agency-1", null)), identities.links)
        assertEquals("hash:original", identities.rows.getValue("known@example.test").passwordHash)
        assertEquals(emptyList<String>(), hasher.hashed)
    }

    @Test
    fun `an Agency account created for a new email opens its login`() {
        val created = agencyService().execute(CreateAgencyCredentialCommand("agency-1", "fresh@example.test", "typed-password-1"))

        assertFalse(created.usesExistingLogin)
        assertEquals("hash:typed-password-1", identities.rows.getValue("fresh@example.test").passwordHash)
        assertEquals(listOf("typed-password-1"), hasher.hashed)
    }

    @Test
    fun `changing email to an existing login refuses the move and keeps both credentials`() {
        val original = identities.open("old@example.test", "hash:old")
        val existing = identities.open("known@example.test", "hash:known")
        val subject = Subject(SubjectType.AGENCY, "agency-1", null)
        identities.link(original.id, subject, now)
        val failure =
            assertThrows(AccountProvisioningException::class.java) {
                com.diid.stayflow.authentication.application.service
                    .ChangeLoginEmailService(
                        identities,
                        policy,
                        securityMail,
                        work,
                        clock,
                    ).execute(
                        com.diid.stayflow.authentication.application.command.ChangeLoginEmailCommand(
                            "AGENCY",
                            subject.id,
                            null,
                            "KNOWN@example.test",
                        ),
                    )
            }
        assertEquals("ACCOUNT_CONFLICT", failure.code)
        assertEquals(original, identities.findBySubject(subject))
        assertEquals(existing, identities.findByEmail("known@example.test"))
        assertEquals(2, identities.rows.size)
        assertEquals(emptyList<String>(), notices, "a refused move tells nobody")
    }

    @Test
    fun `changing email to a new login preserves the password and other roles on the old login`() {
        val original = identities.open("old@example.test", "hash:old")
        val subject = Subject(SubjectType.AGENCY, "agency-1", null)
        val other = Subject(SubjectType.OWNER, "owner-1", null)
        identities.link(original.id, subject, now)
        identities.link(original.id, other, now)
        com.diid.stayflow.authentication.application.service.ChangeLoginEmailService(identities, policy, securityMail, work, clock).execute(
            com.diid.stayflow.authentication.application.command
                .ChangeLoginEmailCommand("AGENCY", subject.id, null, " NEW@example.test "),
        )
        assertEquals("new@example.test", identities.findBySubject(subject)?.email)
        assertEquals("hash:old", identities.findBySubject(subject)?.passwordHash)
        assertEquals(original, identities.findBySubject(other))
        assertEquals(2, identities.rows.size)
        assertEquals(listOf("old@example.test>new@example.test"), notices, "both the old and the new address are told, once")
    }

    private fun ownerService(registrations: Registrations) = CreateOwnerAccountService(provisioning, registrations, policy, work, clock)

    private fun staffService(profileEmail: String = "known@example.test") =
        CreateStaffCredentialService(
            Direct,
            object : StaffIdentityProfiles {
                override fun find(
                    accommodationId: String?,
                    staffId: String?,
                    email: String?,
                    lock: Boolean,
                ) = StaffIdentityProfile("staff-1", "hotel-1", profileEmail, "Staff", true)
            },
            provisioning,
            identities,
            policy,
        )

    private fun agencyService() = CreateAgencyCredentialService(provisioning, identities, policy, work, clock)

    private object Direct : IdentityUnitOfWork {
        override fun <T> execute(block: () -> T): T = block()
    }

    private class Hasher : PasswordHasher {
        val hashed = mutableListOf<String>()

        override fun passwordHash(password: String): String {
            hashed += password
            return "hash:$password"
        }

        override fun passwordMatches(
            password: String,
            hash: String?,
        ) = hash == "hash:$password"
    }

    private class Registrations : OwnerRegistrationRepository {
        val created = mutableListOf<OwnerRegistration>()

        override fun create(owner: OwnerRegistration) {
            created += owner
        }
    }

    private class Identities : LoginIdentityRepository {
        override fun lockAccounts(
            subjects: List<Subject>,
            emails: List<String>,
        ): LoginIdentityLock {
            emails.forEach(::lockEmail)
            return LoginIdentityLock.LOCKED
        }

        val rows = linkedMapOf<String, LoginIdentity>()
        val links = mutableListOf<Pair<String, Subject>>()
        val calls = mutableListOf<String>()

        fun open(
            email: String,
            hash: String,
        ) = LoginIdentity("identity-$email", email, hash).also { rows[email] = it }

        override fun findByEmail(
            email: String,
            lock: Boolean,
        ): LoginIdentity? {
            calls += "find"
            return rows[email]
        }

        override fun lockEmail(email: String) {
            calls += "lock"
        }

        override fun create(
            identity: LoginIdentity,
            now: Instant,
        ) {
            calls += "create"
            if (rows.putIfAbsent(identity.email, identity) != null) {
                throw com.diid.stayflow.authentication.domain.exception
                    .LoginEmailTakenException()
            }
        }

        override fun link(
            identityId: String,
            subject: Subject,
            now: Instant,
        ) {
            links += identityId to subject
        }

        override fun findBySubject(
            subject: Subject,
            lock: Boolean,
        ): LoginIdentity? = links.singleOrNull { it.second == subject }?.first?.let { id -> rows.values.find { it.id == id } }

        override fun subjects(identityId: String) = links.filter { it.first == identityId }.map { it.second }

        override fun move(
            subject: Subject,
            identityId: String,
            now: Instant,
        ) {
            links.removeIf { it.second == subject }
            links += identityId to subject
        }

        override fun delete(identityId: String) {
            rows.entries.removeIf { it.value.id == identityId }
        }

        override fun updatePassword(
            identityId: String,
            hash: String,
            now: Instant,
        ) = error("Not used in this test")
    }
}
