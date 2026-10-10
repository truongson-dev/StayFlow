package com.diid.stayflow.authentication.application

import com.diid.stayflow.authentication.application.command.ActionVerificationScope
import com.diid.stayflow.authentication.application.command.ChangeAccountPasswordCommand
import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.command.ForgotPasswordCommand
import com.diid.stayflow.authentication.application.command.RefreshIdentityCommand
import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.command.RequestOtpCommand
import com.diid.stayflow.authentication.application.command.ResetPasswordCommand
import com.diid.stayflow.authentication.application.command.VerifyOtpCommand
import com.diid.stayflow.authentication.application.port.outbound.AccountSecurityMail
import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.application.port.outbound.IdentityPermissionSnapshot
import com.diid.stayflow.authentication.application.port.outbound.IdentityPermissions
import com.diid.stayflow.authentication.application.port.outbound.IdentityTokens
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.port.outbound.SecretGenerator
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.service.AuthenticateAccessService
import com.diid.stayflow.authentication.application.service.AuthenticationTransaction
import com.diid.stayflow.authentication.application.service.ChangeAccountPasswordService
import com.diid.stayflow.authentication.application.service.ConsumeActionVerificationService
import com.diid.stayflow.authentication.application.service.CredentialAuthenticator
import com.diid.stayflow.authentication.application.service.CredentialRotation
import com.diid.stayflow.authentication.application.service.ForgotPasswordService
import com.diid.stayflow.authentication.application.service.OtpChallengeIssuer
import com.diid.stayflow.authentication.application.service.OtpChallengeVerifier
import com.diid.stayflow.authentication.application.service.RefreshIdentityService
import com.diid.stayflow.authentication.application.service.RequestActionVerificationService
import com.diid.stayflow.authentication.application.service.RequestOtpService
import com.diid.stayflow.authentication.application.service.RequestRevokePermissionsVerificationService
import com.diid.stayflow.authentication.application.service.RequestRoomActivationVerificationService
import com.diid.stayflow.authentication.application.service.ResetPasswordService
import com.diid.stayflow.authentication.application.service.RevokePermissionsVerificationSession
import com.diid.stayflow.authentication.application.service.RoomActivationVerificationSession
import com.diid.stayflow.authentication.application.service.SessionIssuer
import com.diid.stayflow.authentication.application.service.SignInFlow
import com.diid.stayflow.authentication.application.service.VerifyOtpService
import com.diid.stayflow.authentication.application.service.VerifyRevokePermissionsService
import com.diid.stayflow.authentication.application.service.VerifyRoomActivationService
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.exception.OtpCooldownException
import com.diid.stayflow.authentication.domain.model.AccessGrant
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.GuestAccess
import com.diid.stayflow.authentication.domain.model.LoginIdentity
import com.diid.stayflow.authentication.domain.model.LoginIdentityLock
import com.diid.stayflow.authentication.domain.model.OtpChallenge
import com.diid.stayflow.authentication.domain.model.OtpCodeConfiguration
import com.diid.stayflow.authentication.domain.model.OtpCodeType
import com.diid.stayflow.authentication.domain.model.RefreshSession
import com.diid.stayflow.authentication.domain.model.SignInEntrance
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.model.VerificationScope
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.GuestAccessRepository
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import com.diid.stayflow.authentication.domain.service.AdminNetworkPolicy
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import com.diid.stayflow.authentication.domain.service.OtpCodeConfigurationPolicy
import com.diid.stayflow.authentication.domain.service.SessionPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

/** No Spring, JPA, HTTP or database: verifies orchestration against transactional ports. */
class AuthenticationUseCaseTransactionTest {
    @Test fun `console roles come from the single password of the email without issuing credentials and exclude Admin`() {
        val admin = account.copy(subject = Subject(SubjectType.ADMIN, "admin", null))
        val agency = account.copy(subject = Subject(SubjectType.AGENCY, "agency", null))
        state.accountRows[admin.subject.id] = admin
        state.accountRows[agency.subject.id] = agency
        val roles = authenticator.roles(SignInEntrance.CONSOLE, " STAFF@EXAMPLE.TEST ", "correct-password-123")
        assertEquals(listOf(SubjectType.AGENCY, SubjectType.STAFF), roles.map { it.subject.type })
        assertEquals(0, secrets.dummyVerifications)
        assertTrue(state.challengeRows.isEmpty())
        assertTrue(state.sessionRows.isEmpty())
    }

    @Test fun `each entrance offers only the roles it serves in its own order`() {
        val owner = account.copy(subject = Subject(SubjectType.OWNER, "owner", null))
        val agency = account.copy(subject = Subject(SubjectType.AGENCY, "agency", null))
        state.accountRows[owner.subject.id] = owner
        state.accountRows[agency.subject.id] = agency
        assertEquals(
            listOf(SubjectType.OWNER, SubjectType.AGENCY, SubjectType.STAFF),
            authenticator.roles(SignInEntrance.CONSOLE, account.email, "correct-password-123").map { it.subject.type },
        )
        assertEquals(
            listOf(SubjectType.OWNER, SubjectType.STAFF),
            authenticator.roles(SignInEntrance.HOTEL, account.email, "correct-password-123").map { it.subject.type },
        )
        state.accountRows.remove(owner.subject.id)
        assertEquals(
            listOf(SubjectType.STAFF),
            authenticator.roles(SignInEntrance.HOTEL, account.email, "correct-password-123").map { it.subject.type },
        )
    }

    @Test fun `roles exclude inactive accounts and unavailable hotels and a wrong password or unknown email offers none`() {
        val agency = account.copy(subject = Subject(SubjectType.AGENCY, "agency", null))
        state.accountRows[agency.subject.id] = agency
        state.accountRows["staff"] = account.copy(accommodationAvailable = false)
        assertEquals(
            listOf(SubjectType.AGENCY),
            authenticator.roles(SignInEntrance.CONSOLE, account.email, "correct-password-123").map { it.subject.type },
        )
        state.accountRows["agency"] = agency.copy(active = false)
        assertTrue(authenticator.roles(SignInEntrance.CONSOLE, account.email, "correct-password-123").isEmpty())
        state.accountRows["staff"] = account
        assertTrue(authenticator.roles(SignInEntrance.CONSOLE, account.email, "other-password-123").isEmpty())
        assertEquals(0, secrets.dummyVerifications)
        assertTrue(authenticator.roles(SignInEntrance.CONSOLE, "unknown@example.test", "correct-password-123").isEmpty())
        assertEquals(1, secrets.dummyVerifications)
    }

    @Test fun `a chosen role signs in with the shared password and a role the email lacks is refused`() {
        val owner = account.copy(subject = Subject(SubjectType.OWNER, "owner", null))
        val agency = account.copy(subject = Subject(SubjectType.AGENCY, "agency", null))
        state.accountRows[owner.subject.id] = owner
        state.accountRows[agency.subject.id] = agency
        for (role in listOf(owner, agency)) {
            assertEquals(
                role.subject,
                authenticator.authenticate(role.subject.type.name, account.email, "correct-password-123", null).subject,
            )
        }
        assertEquals(account.subject, authenticator.authenticate("STAFF", account.email, "correct-password-123", "hotel").subject)
        // A person that only holds an Owner role cannot enter as Agency, and the password is checked against a dummy hash.
        state.accountRows.remove(agency.subject.id)
        assertThrows(IdentityAuthenticationException::class.java) {
            authenticator.authenticate("AGENCY", account.email, "correct-password-123", null)
        }
        assertEquals(1, secrets.dummyVerifications)
    }

    @Test fun `apps that omit the type but name a hotel keep meaning staff and the hotel is only a hint`() {
        val owner = account.copy(subject = Subject(SubjectType.OWNER, "owner", null), email = "owner@example.test")
        state.accountRows[owner.subject.id] = owner
        // The email is globally unique, so the hotel never selects the account; it only marks the legacy Staff request.
        for (hotel in listOf("hotel", "other-hotel")) {
            assertEquals(account.subject, authenticator.authenticate(null, account.email, "correct-password-123", hotel).subject)
        }
        assertThrows(IdentityAuthenticationException::class.java) {
            authenticator.authenticate(null, owner.email, "correct-password-123", "hotel")
        }
        assertEquals(owner.subject, authenticator.authenticate(null, owner.email, "correct-password-123", null).subject)
    }

    // --- Admin network gate: the Admin account is usable only through the private admin network ---

    private val admin by lazy { account.copy(subject = Subject(SubjectType.ADMIN, "admin", null), email = "admin@example.test") }

    private fun refused(block: () -> Unit) {
        val failure = assertThrows(IdentityAuthenticationException::class.java) { block() }
        assertEquals("AUTHENTICATION_FAILED", failure.code)
    }

    @Test fun `Admin sign-in OTP is issued only through the admin network and a public request fails like a wrong password`() {
        state.accountRows[admin.subject.id] = admin
        val useCase = RequestOtpService(transaction, authenticator, issuer, clock)
        val command = RequestOtpCommand(admin.email, "correct-password-123", type = "ADMIN")
        refused { useCase.execute(command) }
        // The same dummy hash check as for an unknown email, and no code is staged or mailed.
        assertEquals(1, secrets.dummyVerifications)
        assertEquals(0, email.deliveries)
        assertTrue(state.challengeRows.isEmpty())
        val challenge = useCase.execute(command.copy(viaAdminNetwork = true))
        assertEquals(admin.subject, state.challengeRows.getValue(challenge.challengeId).subject)
        assertEquals(1, email.deliveries)
    }

    @Test fun `the admin network gate leaves every other account type untouched`() {
        val useCase = RequestOtpService(transaction, authenticator, issuer, clock)
        for (viaAdminNetwork in listOf(false, true)) {
            clock.now = clock.now.plusSeconds(61)
            val challenge = useCase.execute(RequestOtpCommand(account.email, "correct-password-123", viaAdminNetwork = viaAdminNetwork))
            assertEquals(account.subject, state.challengeRows.getValue(challenge.challengeId).subject)
        }
    }

    @Test fun `forgot password for Admin from outside is answered as if no such Admin existed`() {
        state.accountRows[admin.subject.id] = admin
        val useCase =
            ForgotPasswordService(
                transaction,
                state.accounts,
                state.identities,
                issuer,
                secrets,
                email,
                credentialPolicy,
                otpPolicy,
                clock,
                adminNetwork,
            )
        val outside = useCase.execute(ForgotPasswordCommand(admin.email, type = "ADMIN"))
        val unknown = useCase.execute(ForgotPasswordCommand("nobody@example.test", type = "ADMIN"))
        assertEquals(
            secrets.digest(otpPolicy.resetRequestMaterial("", admin.email, clock.now, OtpChallengePolicy.ADMIN_NAMESPACE)),
            outside.challengeId,
        )
        assertEquals(
            secrets.digest(otpPolicy.resetRequestMaterial("", "nobody@example.test", clock.now, OtpChallengePolicy.ADMIN_NAMESPACE)),
            unknown.challengeId,
        )
        assertTrue(state.challengeRows.isEmpty())
        assertEquals(0, email.deliveries)
        val inside = useCase.execute(ForgotPasswordCommand(admin.email, type = "ADMIN", viaAdminNetwork = true))
        assertEquals(admin.subject, state.challengeRows.getValue(inside.challengeId).subject)
        assertEquals(1, email.deliveries)
    }

    @Test fun `an Admin sign-in challenge is consumed only through the admin network and a public attempt is not counted`() {
        state.accountRows[admin.subject.id] = admin
        val challenge =
            otpPolicy.issue(
                "otp",
                admin,
                ChallengePurpose.EMAIL_VERIFICATION,
                secrets.digest("otp:123456"),
                secrets.digest(otpPolicy.actionMaterial(admin)),
                clock.now,
                scope = VerificationScope.Account,
            )
        state.challengeRows[challenge.id] = challenge
        val useCase = VerifyOtpService(transaction, verifier, signInFlow, clock)
        refused { useCase.execute(VerifyOtpCommand("otp", "123456")) }
        assertEquals(challenge, state.challengeRows.getValue("otp"))
        assertTrue(state.sessionRows.isEmpty())
        useCase.execute(VerifyOtpCommand("otp", "123456", viaAdminNetwork = true))
        assertEquals(1, state.sessionRows.size)
        assertEquals(
            admin.subject,
            state.sessionRows.values
                .single()
                .subject,
        )
    }

    @Test fun `an Admin password reset is accepted only through the admin network and the challenge stays unused`() {
        state.accountRows[admin.subject.id] = admin
        val challenge =
            otpPolicy.issue(
                "otp",
                admin,
                ChallengePurpose.PASSWORD_RESET,
                secrets.digest("otp:123456"),
                secrets.digest(otpPolicy.actionMaterial(admin)),
                clock.now,
                scope = VerificationScope.Account,
            )
        state.challengeRows[challenge.id] = challenge
        val useCase = ResetPasswordService(transaction, verifier, rotation, secrets, credentialPolicy, clock)
        refused { useCase.execute(ResetPasswordCommand("otp", "123456", "new-password-123")) }
        assertEquals(challenge, state.challengeRows.getValue("otp"))
        assertEquals(admin.passwordHash, state.accountRows.getValue("admin").passwordHash)
        useCase.execute(ResetPasswordCommand("otp", "123456", "new-password-123", viaAdminNetwork = true))
        assertEquals(secrets.passwordHash("new-password-123"), state.accountRows.getValue("admin").passwordHash)
    }

    @Test fun `an Admin session refreshes only through the admin network and a refused refresh keeps the session usable`() {
        state.accountRows[admin.subject.id] = admin
        val session = sessionPolicy.issue(admin, "session", "jti", "family", secrets.digest("secret"), clock.now)
        state.sessionRows[session.id] = session
        val useCase = RefreshIdentityService(transaction, state.accounts, state.sessions, sessions, secrets, clock, adminNetwork)
        refused { useCase.execute(RefreshIdentityCommand("jti.secret")) }
        assertEquals(session, state.sessionRows.getValue("session"))
        assertEquals(1, state.sessionRows.size)
        useCase.execute(RefreshIdentityCommand("jti.secret", viaAdminNetwork = true))
        assertEquals(2, state.sessionRows.size)
    }

    @Test fun `an Admin access token is accepted only through the admin network and carries that origin on`() {
        state.accountRows[admin.subject.id] = admin
        state.accountRows[account.subject.id] = account
        for (subject in listOf(admin, account)) {
            state.sessionRows["session-${subject.subject.id}"] =
                sessionPolicy.issue(subject, "session-${subject.subject.id}", "jti-${subject.subject.id}", "family", "hash", clock.now)
        }
        val tokens =
            object : IdentityTokens {
                override fun issueAccess(grant: AccessGrant) = error("Not used in this test")

                override fun readAccess(token: String): AccessGrant {
                    val subject = if (token == "admin") admin.subject else account.subject
                    return AccessGrant("session-${subject.id}", subject, clock.now.plusSeconds(600))
                }
            }
        val guests =
            object : GuestAccessRepository {
                override fun find(
                    reservationId: String,
                    expectedAccommodationId: String?,
                    lock: Boolean,
                ): GuestAccess? = null
            }
        val permissions = IdentityPermissions { _, _ -> IdentityPermissionSnapshot(setOf("manager"), emptySet()) }
        val useCase =
            AuthenticateAccessService(transaction, state.accounts, guests, state.sessions, tokens, clock, permissions, adminNetwork)
        refused { useCase.execute(AuthenticateAccessQuery("admin")) }
        val inside = useCase.execute(AuthenticateAccessQuery("admin", viaAdminNetwork = true))
        assertEquals("ADMIN", inside.type)
        assertTrue(inside.viaAdminNetwork)
        // Staff and every other human account never depended on the origin.
        for (viaAdminNetwork in listOf(false, true)) {
            assertEquals("STAFF", useCase.execute(AuthenticateAccessQuery("staff", viaAdminNetwork)).type)
        }
    }

    private class MutableClock(
        var now: Instant = Instant.parse("2026-09-05T12:00:30Z"),
    ) : Clock() {
        override fun instant() = now

        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId): Clock = this
    }

    private class Secrets :
        PasswordHasher,
        SecretGenerator,
        SecretDigester {
        var dummyVerifications = 0
        var codesGenerated = 0

        override fun passwordHash(password: String) = "password:$password"

        override fun passwordMatches(
            password: String,
            hash: String?,
        ): Boolean {
            if (hash == null) dummyVerifications++
            return hash == passwordHash(password)
        }

        override fun randomToken() = "random-secret"

        override fun randomCode() = (123456 + codesGenerated++).toString()

        override fun digest(value: String) = "digest:$value"

        override fun matchesDigest(
            value: String,
            digest: String,
        ) = this.digest(value) == digest
    }

    private class Tokens : IdentityTokens {
        var failIssue = false

        override fun issueAccess(grant: AccessGrant): String {
            if (failIssue) throw IllegalStateException("Signing adapter failed")
            return "access:${grant.sessionId}"
        }

        override fun readAccess(token: String): AccessGrant = error("Not used in this test")
    }

    private class Email : VerificationEmail {
        var deliveries = 0

        override fun send(
            email: String,
            name: String?,
            purpose: ChallengePurpose,
            code: String,
            expiresAt: Instant,
        ) {
            deliveries++
        }
    }

    private class State : IdentityUnitOfWork {
        var accountRows = mutableMapOf<String, Account>()
        var challengeRows = mutableMapOf<String, OtpChallenge>()
        var sessionRows = mutableMapOf<String, RefreshSession>()
        val events = mutableListOf<String>()
        var transactions = 0
        var commits = 0
        var rollbacks = 0
        var failRevocation = false
        var afterAccountLock: () -> Unit = {}

        override fun <T> execute(block: () -> T): T {
            transactions++
            val accountsBefore = accountRows.toMutableMap()
            val challengesBefore = challengeRows.toMutableMap()
            val sessionsBefore = sessionRows.toMutableMap()
            return try {
                block().also { commits++ }
            } catch (failure: RuntimeException) {
                accountRows = accountsBefore
                challengeRows = challengesBefore
                sessionRows = sessionsBefore
                rollbacks++
                throw failure
            }
        }

        private fun normalized(email: String) = CredentialPolicy().normalizeEmail(email)

        /** Owner, Staff and Agency accounts of one email share a credential; Admin keeps its own row. */
        private fun people(email: String) =
            accountRows.values.filter {
                it.subject.type != SubjectType.ADMIN &&
                    normalized(it.email) == email
            }

        val accounts =
            object : AccountRepository {
                override fun findAdminByEmail(email: String): Account? =
                    accountRows.values.singleOrNull { it.subject.type == SubjectType.ADMIN && normalized(it.email) == email }

                override fun find(
                    subject: Subject,
                    lock: Boolean,
                ): Account? {
                    if (lock) {
                        events += "account:lock"
                        afterAccountLock()
                    }
                    return accountRows[subject.id]?.takeIf { it.subject == subject }
                }

                override fun updatePassword(
                    subject: Subject,
                    hash: String,
                    now: Instant,
                ) {
                    val changed = accountRows.getValue(subject.id)
                    val sharing = if (subject.type == SubjectType.ADMIN) listOf(changed) else people(normalized(changed.email))
                    sharing.forEach { accountRows[it.subject.id] = it.copy(passwordHash = hash) }
                }
            }
        val identities =
            object : LoginIdentityRepository {
                override fun lockAccounts(
                    subjects: List<Subject>,
                    emails: List<String>,
                ): LoginIdentityLock {
                    emails.forEach(::lockEmail)
                    return LoginIdentityLock.LOCKED
                }

                override fun findByEmail(
                    email: String,
                    lock: Boolean,
                ): LoginIdentity? = people(email).firstOrNull()?.let { LoginIdentity(email, email, it.passwordHash) }

                override fun findBySubject(
                    subject: Subject,
                    lock: Boolean,
                ): LoginIdentity? =
                    accountRows[subject.id]
                        ?.takeIf { it.subject.type != SubjectType.ADMIN }
                        ?.let { findByEmail(normalized(it.email), lock) }

                override fun subjects(identityId: String): List<Subject> =
                    people(identityId)
                        .map { it.subject }
                        .sortedBy { listOf(SubjectType.OWNER, SubjectType.STAFF, SubjectType.AGENCY).indexOf(it.type) }

                override fun lockEmail(email: String) = error("Not used in this test")

                override fun create(
                    identity: LoginIdentity,
                    now: Instant,
                ) = error("Not used in this test")

                override fun link(
                    identityId: String,
                    subject: Subject,
                    now: Instant,
                ) = error("Not used in this test")

                override fun move(
                    subject: Subject,
                    identityId: String,
                    now: Instant,
                ) = error("Not used in this test")

                override fun delete(identityId: String) = error("Not used in this test")

                override fun updatePassword(
                    identityId: String,
                    hash: String,
                    now: Instant,
                ) = error("Not used in this test: the account port applies the shared credential")
            }
        val challenges =
            object : OtpChallengeRepository {
                override fun save(challenge: OtpChallenge) {
                    challengeRows[challenge.id] = challenge
                }

                override fun find(
                    id: String,
                    lock: Boolean,
                ): OtpChallenge? {
                    if (lock) events += "otp:lock"
                    return challengeRows[id]
                }

                override fun latest(
                    subject: Subject,
                    purpose: ChallengePurpose,
                    scope: VerificationScope,
                ): OtpChallenge? =
                    challengeRows.values
                        .filter {
                            it.subject == subject && it.purpose == purpose &&
                                it.scope == scope
                        }.maxByOrNull { it.createdAt }

                override fun invalidateScope(
                    subject: Subject,
                    purpose: ChallengePurpose,
                    scope: VerificationScope,
                    now: Instant,
                ) {
                    challengeRows.replaceAll { _, value ->
                        if (value.subject == subject && value.purpose == purpose && value.scope == scope) value.invalidate(now) else value
                    }
                }

                override fun invalidate(
                    subject: Subject,
                    purpose: ChallengePurpose,
                    now: Instant,
                ) {
                    challengeRows.replaceAll { _, value ->
                        if (value.subject == subject &&
                            value.purpose == purpose
                        ) {
                            value.invalidate(now)
                        } else {
                            value
                        }
                    }
                }
            }
        val sessions =
            object : RefreshSessionRepository {
                override fun findByJti(
                    jti: String,
                    lock: Boolean,
                ): RefreshSession? {
                    if (lock) events += "session:lock"
                    return sessionRows.values.singleOrNull { it.refreshJti == jti }
                }

                override fun findById(id: String) = sessionRows[id]

                override fun currentInFamily(
                    familyId: String,
                    lock: Boolean,
                ): RefreshSession? {
                    if (lock) events += "session:lock"
                    return sessionRows.values.singleOrNull { it.familyId == familyId && !it.isReplay() }
                }

                override fun save(session: RefreshSession) {
                    sessionRows[session.id] = session
                }

                override fun familyStartedAt(familyId: String) =
                    sessionRows.values.filter { it.familyId == familyId }.minOfOrNull { it.issuedAt }

                override fun revokeFamily(
                    familyId: String,
                    now: Instant,
                ) {
                    sessionRows.replaceAll { _, value -> if (value.familyId == familyId) value.revoke(now) else value }
                }

                override fun revokeSubject(
                    subject: Subject,
                    now: Instant,
                ) {
                    if (failRevocation) throw IllegalStateException("Session storage failed")
                    sessionRows.replaceAll { _, value -> if (value.subject == subject) value.revoke(now) else value }
                }
            }
    }

    private val clock = MutableClock()
    private val state = State()
    private val secrets = Secrets()
    private val tokens = Tokens()
    private val email = Email()
    private val account =
        Account(
            Subject(SubjectType.STAFF, "staff", "hotel"),
            "staff@example.test",
            secrets.passwordHash("correct-password-123"),
            true,
        )
    private val credentialPolicy = CredentialPolicy()
    private val adminNetwork = AdminNetworkPolicy()
    private val otpPolicy = OtpChallengePolicy()
    private val sessionPolicy = SessionPolicy()
    private val transaction = AuthenticationTransaction(state)
    private val authenticator = CredentialAuthenticator(state.accounts, state.identities, secrets, credentialPolicy, adminNetwork)
    private val securityNotices = mutableListOf<String>()
    private val securityMail =
        object : AccountSecurityMail {
            override fun passwordChanged(
                email: String,
                name: String?,
            ) {
                securityNotices += "password:$email"
            }

            override fun loginEmailChanged(
                oldEmail: String,
                newEmail: String,
                name: String?,
            ) {
                securityNotices += "email:$oldEmail>$newEmail"
            }

            override fun ownerAccountStatusChanged(
                email: String,
                name: String?,
                active: Boolean,
            ) {
                securityNotices += "owner:$email:$active"
            }
        }
    private val rotation = CredentialRotation(state.accounts, state.identities, state.sessions, state.challenges, securityMail)
    private val verifier = OtpChallengeVerifier(state.accounts, state.challenges, secrets, otpPolicy, adminNetwork)
    private val issuer = OtpChallengeIssuer(state.challenges, secrets, secrets, email, otpPolicy)
    private val sessions = SessionIssuer(state.sessions, secrets, secrets, tokens, sessionPolicy)
    private val permissions = IdentityPermissions { _, _ -> IdentityPermissionSnapshot(setOf("manager"), emptySet()) }
    private val signInFlow = SignInFlow(sessions)

    init {
        state.accountRows[account.subject.id] = account
    }

    private fun demoIssuer() =
        OtpChallengeIssuer(
            state.challenges,
            secrets,
            secrets,
            email,
            otpPolicy,
            OtpCodeConfigurationPolicy(mapOf("apple.stayflow@gmail.com" to OtpCodeConfiguration(OtpCodeType.FIXED, "123456"))),
        )

    @Test fun `fixed demo sign in still needs password consumes its challenge and does not send email`() {
        val demo = account.copy(email = "apple.stayflow@gmail.com")
        state.accountRows[account.subject.id] = demo
        val request = RequestOtpService(transaction, authenticator, demoIssuer(), clock)
        assertThrows(IdentityAuthenticationException::class.java) {
            request.execute(RequestOtpCommand(email = demo.email, password = "wrong-password", accommodationId = "hotel", type = "STAFF"))
        }
        assertTrue(state.challengeRows.isEmpty())
        val challenge =
            request.execute(
                RequestOtpCommand(email = demo.email, password = "correct-password-123", accommodationId = "hotel", type = "STAFF"),
            )
        assertEquals(0, secrets.codesGenerated)
        assertEquals(0, email.deliveries)
        val verify = VerifyOtpService(transaction, verifier, signInFlow, clock)
        assertThrows(IdentityAuthenticationException::class.java) { verify.execute(VerifyOtpCommand(challenge.challengeId, "999999")) }
        assertEquals(1, state.challengeRows.getValue(challenge.challengeId).attemptCount)
        verify.execute(VerifyOtpCommand(challenge.challengeId, "123456"))
        assertNotNull(state.challengeRows.getValue(challenge.challengeId).consumedAt)
        assertEquals(1, state.sessionRows.size)
        assertThrows(IdentityAuthenticationException::class.java) { verify.execute(VerifyOtpCommand(challenge.challengeId, "123456")) }
    }

    @Test fun `normal account still generates random mailed code and rejects the demo code`() {
        secrets.codesGenerated = 10
        val request = RequestOtpService(transaction, authenticator, demoIssuer(), clock)
        val challenge =
            request.execute(
                RequestOtpCommand(email = account.email, password = "correct-password-123", accommodationId = "hotel", type = "STAFF"),
            )
        assertEquals(11, secrets.codesGenerated)
        assertEquals(1, email.deliveries)
        val verify = VerifyOtpService(transaction, verifier, signInFlow, clock)
        assertThrows(IdentityAuthenticationException::class.java) { verify.execute(VerifyOtpCommand(challenge.challengeId, "123456")) }
        verify.execute(VerifyOtpCommand(challenge.challengeId, "123466"))
        assertEquals(1, state.sessionRows.size)
    }

    @Test fun `fixed challenges still expire respect cooldown and lock after five wrong codes`() {
        val demo = account.copy(email = "apple.stayflow@gmail.com")
        state.accountRows[account.subject.id] = demo
        val request = RequestOtpService(transaction, authenticator, demoIssuer(), clock)
        val command = RequestOtpCommand(email = demo.email, password = "correct-password-123", accommodationId = "hotel", type = "STAFF")
        val challenge = request.execute(command)
        assertEquals(challenge, request.execute(command))
        val verify = VerifyOtpService(transaction, verifier, signInFlow, clock)
        repeat(5) {
            assertThrows(IdentityAuthenticationException::class.java) { verify.execute(VerifyOtpCommand(challenge.challengeId, "999999")) }
        }
        assertThrows(IdentityAuthenticationException::class.java) { verify.execute(VerifyOtpCommand(challenge.challengeId, "123456")) }
        assertTrue(state.sessionRows.isEmpty())
        clock.now =
            state.challengeRows
                .getValue(challenge.challengeId)
                .expiresAt
                .plusSeconds(1)
        val next = request.execute(command)
        clock.now = state.challengeRows.getValue(next.challengeId).expiresAt
        assertThrows(IdentityAuthenticationException::class.java) { verify.execute(VerifyOtpCommand(next.challengeId, "123456")) }
    }

    private fun seedChallenge(purpose: ChallengePurpose = ChallengePurpose.EMAIL_VERIFICATION): OtpChallenge {
        val challenge =
            otpPolicy.issue(
                "otp",
                account,
                purpose,
                secrets.digest("otp:123456"),
                secrets.digest(otpPolicy.actionMaterial(account)),
                clock.now,
                scope =
                    if (purpose ==
                        ChallengePurpose.ACTION_VERIFICATION
                    ) {
                        VerificationScope.action("test.action", "hotel")
                    } else {
                        VerificationScope.Account
                    },
            )
        state.challengeRows[challenge.id] = challenge
        return challenge
    }

    private fun seedSession(): RefreshSession {
        val session = sessionPolicy.issue(account, "session", "jti", "family", secrets.digest("secret"), clock.now)
        state.sessionRows[session.id] = session
        return session
    }

    @Test fun `revoke OTP stamps only the current login and later checks require no new challenge`() {
        val initial = seedSession()
        val helper =
            RevokePermissionsVerificationSession(
                CurrentIdentity {
                    com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                        "STAFF",
                        "staff",
                        "hotel",
                        account.email,
                        setOf("manager"),
                        emptySet(),
                        initial.id,
                    )
                },
                state.accounts,
                state.sessions,
                clock,
            )
        val request =
            RequestRevokePermissionsVerificationService(
                state,
                helper,
                RequestActionVerificationService(transaction, state.accounts, issuer, email, otpPolicy, clock),
            )
        val verify =
            VerifyRevokePermissionsService(
                state,
                helper,
                state.sessions,
                ConsumeActionVerificationService(state, state.accounts, state.challenges, secrets, otpPolicy, clock),
                clock,
            )
        val command =
            ConsumeActionVerificationCommand(
                "STAFF",
                "staff",
                "hotel",
                "remove-room-read",
                "",
                "",
                scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
            )
        assertFalse(verify.execute(command).accepted)
        val challenge =
            request.execute(
                RequestActionVerificationCommand(
                    "STAFF",
                    "staff",
                    "hotel",
                    command.actionMaterial,
                    scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
                ),
            )
        assertFalse(verify.execute(command.copy(challengeId = challenge.challengeId, code = "000000")).accepted)
        assertNull(state.sessionRows.getValue(initial.id).revokePermissionsVerifiedAt)
        assertTrue(verify.execute(command.copy(challengeId = challenge.challengeId, code = "123456")).accepted)
        assertEquals(clock.now, state.sessionRows.getValue(initial.id).revokePermissionsVerifiedAt)
        assertTrue(verify.execute(command.copy(actionMaterial = "remove-other-right")).accepted)
        assertEquals(1, email.deliveries)
        val refreshed =
            RefreshIdentityService(transaction, state.accounts, state.sessions, sessions, secrets, clock, adminNetwork)
                .execute(RefreshIdentityCommand("jti.secret"))
        val next = state.sessionRows.values.single { it.refreshJti == refreshed.refreshToken!!.substringBefore('.') }
        assertEquals(initial.familyId, next.familyId)
        assertEquals(clock.now, next.revokePermissionsVerifiedAt)
        assertNull(sessions.issue(account, clock.now).session.revokePermissionsVerifiedAt)
    }

    @Test fun `room activation OTP stamps its own field for the current login and survives refresh`() {
        val initial = seedSession()
        val helper =
            RoomActivationVerificationSession(
                CurrentIdentity {
                    com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                        "STAFF",
                        "staff",
                        "hotel",
                        account.email,
                        setOf("manager"),
                        emptySet(),
                        initial.id,
                    )
                },
                state.accounts,
                state.sessions,
                clock,
            )
        val request =
            RequestRoomActivationVerificationService(
                state,
                helper,
                RequestActionVerificationService(transaction, state.accounts, issuer, email, otpPolicy, clock),
            )
        val verify =
            VerifyRoomActivationService(
                state,
                helper,
                state.sessions,
                ConsumeActionVerificationService(state, state.accounts, state.challenges, secrets, otpPolicy, clock),
                clock,
            )
        assertEquals("room-activation-session-v1:6:family:activate-room", helper.material(initial, "activate-room"))
        val command =
            ConsumeActionVerificationCommand(
                "STAFF",
                "staff",
                "hotel",
                "activate-room",
                "",
                "",
                scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
            )
        assertFalse(verify.execute(command).accepted)
        val challenge =
            request.execute(
                RequestActionVerificationCommand(
                    "STAFF",
                    "staff",
                    "hotel",
                    command.actionMaterial,
                    scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
                ),
            )
        assertFalse(verify.execute(command.copy(challengeId = challenge.challengeId, code = "000000")).accepted)
        assertNull(state.sessionRows.getValue(initial.id).roomActivationVerifiedAt)
        assertTrue(verify.execute(command.copy(challengeId = challenge.challengeId, code = "123456")).accepted)
        assertEquals(clock.now, state.sessionRows.getValue(initial.id).roomActivationVerifiedAt)
        assertNull(state.sessionRows.getValue(initial.id).revokePermissionsVerifiedAt)
        assertTrue(verify.execute(command.copy(actionMaterial = "activate-other-room")).accepted)
        // A revoke check in the same login still needs its own OTP.
        val revoke =
            VerifyRevokePermissionsService(
                state,
                RevokePermissionsVerificationSession(
                    CurrentIdentity {
                        com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                            "STAFF",
                            "staff",
                            "hotel",
                            account.email,
                            setOf("manager"),
                            emptySet(),
                            initial.id,
                        )
                    },
                    state.accounts,
                    state.sessions,
                    clock,
                ),
                state.sessions,
                ConsumeActionVerificationService(state, state.accounts, state.challenges, secrets, otpPolicy, clock),
                clock,
            )
        assertFalse(revoke.execute(command.copy(actionMaterial = "remove")).accepted)
        val refreshed =
            RefreshIdentityService(transaction, state.accounts, state.sessions, sessions, secrets, clock, adminNetwork)
                .execute(RefreshIdentityCommand("jti.secret"))
        val next = state.sessionRows.values.single { it.refreshJti == refreshed.refreshToken!!.substringBefore('.') }
        assertEquals(clock.now, next.roomActivationVerifiedAt)
        assertNull(next.revokePermissionsVerifiedAt)
        assertNull(sessions.issue(account, clock.now).session.roomActivationVerifiedAt)
    }

    @Test fun `revoke challenge cannot verify another login and stamp rolls back with caller failure`() {
        val initial = seedSession()
        var activeId = initial.id
        val helper =
            RevokePermissionsVerificationSession(
                CurrentIdentity {
                    com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                        "STAFF",
                        "staff",
                        "hotel",
                        account.email,
                        setOf("manager"),
                        emptySet(),
                        activeId,
                    )
                },
                state.accounts,
                state.sessions,
                clock,
            )
        val request =
            RequestRevokePermissionsVerificationService(
                state,
                helper,
                RequestActionVerificationService(transaction, state.accounts, issuer, email, otpPolicy, clock),
            )
        val verify =
            VerifyRevokePermissionsService(
                state,
                helper,
                state.sessions,
                ConsumeActionVerificationService(state, state.accounts, state.challenges, secrets, otpPolicy, clock),
                clock,
            )
        val challenge =
            request.execute(
                RequestActionVerificationCommand(
                    "STAFF",
                    "staff",
                    "hotel",
                    "remove",
                    scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
                ),
            )
        val command =
            ConsumeActionVerificationCommand(
                "STAFF",
                "staff",
                "hotel",
                "remove",
                challenge.challengeId,
                "123456",
                scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
            )
        val other = sessions.issue(account, clock.now).session
        activeId = other.id
        assertFalse(verify.execute(command).accepted)
        assertNull(state.sessionRows.getValue(other.id).revokePermissionsVerifiedAt)
        activeId = initial.id
        // A separate fresh challenge avoids reusing an action-mismatch-invalidated challenge.
        clock.now = clock.now.plusSeconds(61)
        val next =
            request.execute(
                RequestActionVerificationCommand(
                    "STAFF",
                    "staff",
                    "hotel",
                    "remove",
                    scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
                ),
            )
        assertThrows(IllegalStateException::class.java) {
            state.execute {
                assertTrue(verify.execute(command.copy(challengeId = next.challengeId, code = "123457")).accepted)
                error("History persistence failed")
            }
        }
        assertNull(state.sessionRows.getValue(initial.id).revokePermissionsVerifiedAt)
        assertNull(state.challengeRows.getValue(next.challengeId).consumedAt)
    }

    @Test fun `revoked and inactive sessions cannot bypass action OTP while inactivity does not end login`() {
        val initial = seedSession().withRevokePermissionsVerification(clock.now, clock.now)
        val helper =
            RevokePermissionsVerificationSession(
                CurrentIdentity {
                    com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                        "STAFF",
                        "staff",
                        "hotel",
                        account.email,
                        setOf("manager"),
                        emptySet(),
                        initial.id,
                    )
                },
                state.accounts,
                state.sessions,
                clock,
            )
        state.sessionRows[initial.id] = initial.revoke(clock.now)
        assertThrows(com.diid.stayflow.authentication.application.result.ActionVerificationException::class.java) {
            helper.requireCurrent(account.subject)
        }
        state.sessionRows[initial.id] = initial
        state.accountRows["staff"] = account.copy(active = false)
        assertThrows(com.diid.stayflow.authentication.application.result.ActionVerificationException::class.java) {
            helper.requireCurrent(account.subject)
        }
        state.accountRows["staff"] = account
        clock.now = initial.issuedAt.plusSeconds(400L * 24 * 3600)
        assertEquals(initial, helper.requireCurrent(account.subject))
    }

    @Test fun `OTP rejection persists attempts with account lock preceding challenge lock`() {
        seedChallenge()
        val useCase = VerifyOtpService(transaction, verifier, signInFlow, clock)
        assertThrows(IdentityAuthenticationException::class.java) { useCase.execute(VerifyOtpCommand("otp", "876543")) }
        assertEquals(1, state.challengeRows.getValue("otp").attemptCount)
        assertEquals(listOf("account:lock", "otp:lock"), state.events)
        assertEquals(1, state.transactions)
        assertEquals(1, state.commits)
        assertEquals(0, state.rollbacks)
        assertTrue(state.sessionRows.isEmpty())
    }

    @Test fun `OTP consumption and token issuance roll back together when signing fails`() {
        seedChallenge()
        tokens.failIssue = true
        val useCase = VerifyOtpService(transaction, verifier, signInFlow, clock)
        assertThrows(IllegalStateException::class.java) { useCase.execute(VerifyOtpCommand("otp", "123456")) }
        assertNull(state.challengeRows.getValue("otp").consumedAt)
        assertTrue(state.sessionRows.isEmpty())
        assertEquals(1, state.rollbacks)
        tokens.failIssue = false
        assertNotNull(
            (
                useCase.execute(
                    VerifyOtpCommand("otp", "123456"),
                ) as com.diid.stayflow.authentication.application.result.SignInResult.Authenticated
            ).tokens.refreshToken,
        )
        assertNotNull(state.challengeRows.getValue("otp").consumedAt)
        assertEquals(1, state.sessionRows.size)
    }

    @Test fun `reset uses one transaction and cannot consume OTP or replace password without revoking sessions`() {
        seedChallenge(ChallengePurpose.PASSWORD_RESET)
        seedSession()
        val useCase =
            ResetPasswordService(transaction, verifier, rotation, secrets, credentialPolicy, clock)
        val command = ResetPasswordCommand("otp", "123456", "new-password-123")
        state.failRevocation = true
        assertThrows(IllegalStateException::class.java) { useCase.execute(command) }
        assertEquals(account.passwordHash, state.accountRows.getValue("staff").passwordHash)
        assertNull(state.challengeRows.getValue("otp").consumedAt)
        assertNull(state.sessionRows.getValue("session").revokedAt)
        assertEquals(1, state.transactions)
        state.failRevocation = false
        useCase.execute(command)
        assertEquals(secrets.passwordHash(command.password), state.accountRows.getValue("staff").passwordHash)
        assertNotNull(state.challengeRows.getValue("otp").consumedAt)
        assertNotNull(state.sessionRows.getValue("session").revokedAt)
        assertEquals(2, state.transactions)
        assertEquals(listOf("password:staff@example.test"), securityNotices, "only the committed reset tells the account, once")
    }

    @Test fun `OTP issued to the previous email cannot reset credentials after account email changes`() {
        seedChallenge(ChallengePurpose.PASSWORD_RESET)
        seedSession()
        state.accountRows["staff"] = account.copy(email = "new@example.test")
        val useCase =
            ResetPasswordService(transaction, verifier, rotation, secrets, credentialPolicy, clock)
        assertThrows(IdentityAuthenticationException::class.java) {
            useCase.execute(ResetPasswordCommand("otp", "123456", "new-password-123"))
        }
        assertEquals(account.passwordHash, state.accountRows.getValue("staff").passwordHash)
        assertNull(state.sessionRows.getValue("session").revokedAt)
        assertNull(state.challengeRows.getValue("otp").consumedAt)
        assertNotNull(state.challengeRows.getValue("otp").invalidatedAt)
        assertEquals(1, state.commits)
    }

    @Test fun `request OTP issues a new code at once when the previous one was already used to sign in`() {
        val challenge = seedChallenge()
        val consumed = challenge.attempt(ChallengePurpose.EMAIL_VERIFICATION, true, true, clock.now).challenge
        state.challengeRows[challenge.id] = consumed
        val useCase = RequestOtpService(transaction, authenticator, issuer, clock)

        val result = useCase.execute(RequestOtpCommand(account.email, "correct-password-123", "hotel"))

        assertNotEquals(challenge.id, result.challengeId)
        assertEquals(consumed, state.challengeRows.getValue(challenge.id))
        assertNull(state.challengeRows.getValue(result.challengeId).consumedAt)
        assertEquals(1, email.deliveries)
    }

    @Test fun `request OTP reuses a pending code without resending or resetting failed attempts`() {
        val original =
            (1..2).fold(seedChallenge()) { challenge, _ ->
                challenge.attempt(ChallengePurpose.EMAIL_VERIFICATION, false, true, clock.now).challenge
            }
        state.challengeRows[original.id] = original
        val useCase = RequestOtpService(transaction, authenticator, issuer, clock)

        val result = useCase.execute(RequestOtpCommand(account.email, "correct-password-123"))

        assertEquals(original.id, result.challengeId)
        assertEquals(original, state.challengeRows.getValue(original.id))
        assertEquals(0, email.deliveries)
        assertEquals(0, secrets.codesGenerated)
    }

    @Test fun `request OTP cannot replace locked or stale binding challenges before cooldown ends`() {
        val original = seedChallenge()
        var locked = original
        repeat(OtpChallenge.MAX_ATTEMPTS) {
            locked = locked.attempt(ChallengePurpose.EMAIL_VERIFICATION, false, true, clock.now).challenge
        }
        val cases =
            listOf(
                locked to account,
                original to account.copy(email = "changed@example.test"),
                original to account.copy(passwordHash = secrets.passwordHash("changed-password-123")),
            )
        val useCase = RequestOtpService(transaction, authenticator, issuer, clock)
        for ((challenge, currentAccount) in cases) {
            state.challengeRows[challenge.id] = challenge
            state.accountRows[currentAccount.subject.id] = currentAccount
            val password = if (currentAccount.passwordHash == account.passwordHash) "correct-password-123" else "changed-password-123"
            val failure =
                assertThrows(OtpCooldownException::class.java) {
                    useCase.execute(RequestOtpCommand(currentAccount.email, password, "hotel"))
                }
            assertEquals(challenge.resendAvailableAt, failure.retryAt)
            assertEquals(challenge, state.challengeRows.getValue(challenge.id))
            assertEquals(0, email.deliveries)
            assertEquals(0, secrets.codesGenerated)
        }
    }

    @Test fun `request OTP replaces an invalidated code only when the previous cooldown ends`() {
        val useCase = RequestOtpService(transaction, authenticator, issuer, clock)
        val command = RequestOtpCommand(account.email, "correct-password-123", "hotel")
        val first = useCase.execute(command)
        val issued = state.challengeRows.getValue(first.challengeId)
        val invalidated = issued.invalidate(clock.now)
        state.challengeRows[first.challengeId] = invalidated
        assertThrows(OtpCooldownException::class.java) { useCase.execute(command) }

        clock.now = issued.resendAvailableAt
        val next = useCase.execute(command)
        val replacement = state.challengeRows.getValue(next.challengeId)

        assertNotEquals(first.challengeId, next.challengeId)
        assertEquals(2, secrets.codesGenerated)
        assertEquals(2, email.deliveries)
        assertEquals(0, replacement.attemptCount)
        assertTrue(secrets.matchesDigest(otpPolicy.secretMaterial(next.challengeId, "123457"), replacement.secretHash))
        assertEquals(invalidated, state.challengeRows.getValue(first.challengeId))
    }

    @Test fun `forgot password keeps opaque responses for consumed and locked challenges and unknown accounts`() {
        val original = seedChallenge(ChallengePurpose.PASSWORD_RESET)
        var locked = original
        repeat(OtpChallenge.MAX_ATTEMPTS) {
            locked = locked.attempt(ChallengePurpose.PASSWORD_RESET, false, true, clock.now).challenge
        }
        val consumed = original.attempt(ChallengePurpose.PASSWORD_RESET, true, true, clock.now).challenge
        val useCase =
            ForgotPasswordService(
                transaction,
                state.accounts,
                state.identities,
                issuer,
                secrets,
                email,
                credentialPolicy,
                otpPolicy,
                clock,
                adminNetwork,
            )
        for (challenge in listOf(consumed, locked)) {
            state.challengeRows[challenge.id] = challenge
            val known = useCase.execute(ForgotPasswordCommand(account.email, "hotel"))
            val unknown = useCase.execute(ForgotPasswordCommand("unknown@example.test", "hotel"))
            assertEquals(secrets.digest(otpPolicy.resetRequestMaterial("", account.email, clock.now)), known.challengeId)
            assertEquals(secrets.digest(otpPolicy.resetRequestMaterial("", "unknown@example.test", clock.now)), unknown.challengeId)
            assertEquals(known, useCase.execute(ForgotPasswordCommand(account.email, "hotel")))
            assertEquals(unknown, useCase.execute(ForgotPasswordCommand("unknown@example.test", "hotel")))
            assertEquals(challenge, state.challengeRows.getValue(challenge.id))
            assertEquals(1, state.challengeRows.size)
            assertEquals(0, email.deliveries)
            assertEquals(0, secrets.codesGenerated)
        }
    }

    @Test fun `staff can change only their own scoped password and all credentials revoke atomically`() {
        val session = seedSession()
        for (purpose in ChallengePurpose.entries) {
            val challenge =
                otpPolicy.issue(
                    purpose.name,
                    account,
                    purpose,
                    secrets.digest("code"),
                    secrets.digest(otpPolicy.actionMaterial(account)),
                    clock.now,
                    scope =
                        if (purpose ==
                            ChallengePurpose.ACTION_VERIFICATION
                        ) {
                            VerificationScope.action("test.action", "hotel")
                        } else {
                            VerificationScope.Account
                        },
                )
            state.challengeRows[challenge.id] = challenge
        }
        val actor =
            CurrentIdentity {
                com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                    "STAFF",
                    "staff",
                    "hotel",
                    account.email,
                    emptySet(),
                    emptySet(),
                    session.id,
                )
            }
        val useCase =
            ChangeAccountPasswordService(
                actor,
                state.accounts,
                rotation,
                secrets,
                credentialPolicy,
                transaction,
                clock,
            )
        val input = ChangeAccountPasswordCommand("correct-password-123", "new-password-123")
        assertThrows(IdentityAuthenticationException::class.java) {
            useCase.execute(input.copy(currentPassword = "wrong"))
        }
        assertEquals(account.passwordHash, state.accountRows.getValue("staff").passwordHash)
        assertTrue(state.sessionRows.values.all { it.revokedAt == null })
        state.failRevocation = true
        assertThrows(IllegalStateException::class.java) { useCase.execute(input) }
        assertEquals(account.passwordHash, state.accountRows.getValue("staff").passwordHash)
        assertTrue(state.challengeRows.values.all { it.invalidatedAt == null })
        assertEquals(emptyList<String>(), securityNotices, "a wrong password or a failed change tells nobody")
        state.failRevocation = false
        useCase.execute(input)
        assertEquals(listOf("password:staff@example.test"), securityNotices)
        assertEquals(secrets.passwordHash(input.newPassword), state.accountRows.getValue("staff").passwordHash)
        assertTrue(state.sessionRows.values.all { it.revokedAt == clock.now })
        assertTrue(state.challengeRows.values.all { it.invalidatedAt == clock.now })
        val otherScope =
            CurrentIdentity {
                com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                    "STAFF",
                    "staff",
                    "other-hotel",
                    account.email,
                    emptySet(),
                    emptySet(),
                    session.id,
                )
            }
        assertThrows(IdentityAuthenticationException::class.java) {
            ChangeAccountPasswordService(
                otherScope,
                state.accounts,
                rotation,
                secrets,
                credentialPolicy,
                transaction,
                clock,
            ).execute(input)
        }
    }

    @Test fun `sign in and reset reject a stale email changed before acquiring the account lock`() {
        state.afterAccountLock = { state.accountRows["staff"] = account.copy(email = "changed@example.test") }
        val signIn = RequestOtpService(transaction, authenticator, issuer, clock)
        for (type in listOf("HOTEL", "STAFF")) {
            state.accountRows["staff"] = account
            assertThrows(IdentityAuthenticationException::class.java) {
                signIn.execute(RequestOtpCommand(account.email, "correct-password-123", type = type))
            }
        }
        state.accountRows["staff"] = account
        val reset =
            ForgotPasswordService(
                transaction,
                state.accounts,
                state.identities,
                issuer,
                secrets,
                email,
                credentialPolicy,
                otpPolicy,
                clock,
                adminNetwork,
            )
        assertTrue(reset.execute(ForgotPasswordCommand(account.email, type = "HOTEL")).challengeId.isNotBlank())
        assertEquals(0, email.deliveries)
        assertTrue(state.challengeRows.isEmpty())
    }

    @Test fun `hotel entrance resolves owner and staff while typed clients remain compatible`() {
        val owner = account.copy(subject = Subject(SubjectType.OWNER, "owner", null), email = "owner@example.test")
        state.accountRows[owner.subject.id] = owner
        val useCase = RequestOtpService(transaction, authenticator, issuer, clock)
        for (candidate in listOf(owner, account)) {
            val challenge = useCase.execute(RequestOtpCommand("  ${candidate.email.uppercase()}  ", "correct-password-123", type = "HOTEL"))
            assertEquals(candidate.subject, state.challengeRows.getValue(challenge.challengeId).subject)
        }
        clock.now = clock.now.plusSeconds(61)
        val typed = useCase.execute(RequestOtpCommand(account.email, "correct-password-123"))
        assertEquals(account.subject, state.challengeRows.getValue(typed.challengeId).subject)
        assertThrows(IdentityAuthenticationException::class.java) {
            useCase.execute(RequestOtpCommand(owner.email, "correct-password-123", type = "STAFF"))
        }
    }

    @Test fun `hotel entrance rejects ambiguous inactive accounts and hotel scope without issuing OTP`() {
        state.accountRows["owner"] = account.copy(subject = Subject(SubjectType.OWNER, "owner", null), active = false)
        val useCase = RequestOtpService(transaction, authenticator, issuer, clock)
        assertThrows(IdentityAuthenticationException::class.java) {
            useCase.execute(RequestOtpCommand(account.email, "correct-password-123", type = "HOTEL"))
        }
        assertThrows(IdentityAuthenticationException::class.java) {
            useCase.execute(RequestOtpCommand(account.email, "correct-password-123", "hotel", "HOTEL"))
        }
        assertEquals(0, email.deliveries)
        assertEquals(1, secrets.dummyVerifications)
    }

    @Test fun `typed and unified hotel recovery reuse a stored usable challenge during cooldown in both directions`() {
        val owner = account.copy(subject = Subject(SubjectType.OWNER, "owner", null), email = "owner@example.test")
        val request =
            ForgotPasswordService(
                transaction,
                state.accounts,
                state.identities,
                issuer,
                secrets,
                email,
                credentialPolicy,
                otpPolicy,
                clock,
                adminNetwork,
            )
        val reset =
            ResetPasswordService(transaction, verifier, rotation, secrets, credentialPolicy, clock)
        for (candidate in listOf(account, owner)) {
            for (modes in listOf(listOf(candidate.subject.type.name, "HOTEL"), listOf("HOTEL", candidate.subject.type.name))) {
                state.accountRows[candidate.subject.id] = candidate
                clock.now = clock.now.plusSeconds(61)
                val before = email.deliveries
                val first = request.execute(ForgotPasswordCommand(candidate.email, type = modes[0]))
                val reused = request.execute(ForgotPasswordCommand(candidate.email, type = modes[1]))
                assertEquals(first, reused)
                assertEquals(before + 1, email.deliveries)
                assertEquals(candidate.subject, state.challengeRows.getValue(reused.challengeId).subject)
                val code = (123456 + secrets.codesGenerated - 1).toString()
                reset.execute(ResetPasswordCommand(reused.challengeId, code, "replacement-password-123"))
                assertNotNull(state.challengeRows.getValue(reused.challengeId).consumedAt)
            }
        }
    }

    @Test fun `hotel password recovery uses one public namespace without disclosing resolved account type`() {
        val useCase =
            ForgotPasswordService(
                transaction,
                state.accounts,
                state.identities,
                issuer,
                secrets,
                email,
                credentialPolicy,
                otpPolicy,
                clock,
                adminNetwork,
            )
        val staffChallenge = useCase.execute(ForgotPasswordCommand(account.email, type = "HOTEL"))
        assertEquals(account.subject, state.challengeRows.getValue(staffChallenge.challengeId).subject)
        state.accountRows.clear()
        val absent = useCase.execute(ForgotPasswordCommand(account.email, type = "HOTEL"))
        assertEquals(staffChallenge, absent)
        val owner = account.copy(subject = Subject(SubjectType.OWNER, "owner", null))
        state.accountRows["owner"] = owner
        assertEquals(staffChallenge, useCase.execute(ForgotPasswordCommand(account.email, type = "HOTEL")))
    }

    @Test fun `reset on a multi role email changes the one password and ends sessions and codes of every role`() {
        val agency = account.copy(subject = Subject(SubjectType.AGENCY, "agency", null))
        state.accountRows[agency.subject.id] = agency
        val staffSession = seedSession()
        val agencySession =
            sessionPolicy.issue(
                agency,
                "agency-session",
                "agency-jti",
                "agency-family",
                secrets.digest("secret"),
                clock.now,
            )
        state.sessionRows[agencySession.id] = agencySession
        val agencyChallenge =
            otpPolicy.issue(
                "agency-otp",
                agency,
                ChallengePurpose.EMAIL_VERIFICATION,
                secrets.digest("otp:123456"),
                secrets.digest(otpPolicy.actionMaterial(agency)),
                clock.now,
                scope = VerificationScope.Account,
            )
        state.challengeRows[agencyChallenge.id] = agencyChallenge
        seedChallenge(ChallengePurpose.PASSWORD_RESET)

        ResetPasswordService(transaction, verifier, rotation, secrets, credentialPolicy, clock)
            .execute(ResetPasswordCommand("otp", "123456", "new-password-123"))

        for (id in listOf("staff", "agency")) {
            assertEquals(secrets.passwordHash("new-password-123"), state.accountRows.getValue(id).passwordHash)
        }
        assertNotNull(state.sessionRows.getValue(staffSession.id).revokedAt)
        assertNotNull(state.sessionRows.getValue(agencySession.id).revokedAt)
        assertNotNull(state.challengeRows.getValue("agency-otp").invalidatedAt)
        assertEquals(2, authenticator.roles(SignInEntrance.CONSOLE, account.email, "new-password-123").size)
        assertTrue(authenticator.roles(SignInEntrance.CONSOLE, account.email, "correct-password-123").isEmpty())
    }

    @Test fun `changing the password of one role changes it for every role of the email but never for Admin`() {
        val agency = account.copy(subject = Subject(SubjectType.AGENCY, "agency", null))
        val admin = account.copy(subject = Subject(SubjectType.ADMIN, "admin", null))
        state.accountRows[agency.subject.id] = agency
        state.accountRows[admin.subject.id] = admin
        val session = seedSession()
        val actor =
            CurrentIdentity {
                com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                    "AGENCY",
                    "agency",
                    null,
                    account.email,
                    emptySet(),
                    emptySet(),
                    session.id,
                )
            }
        ChangeAccountPasswordService(actor, state.accounts, rotation, secrets, credentialPolicy, transaction, clock)
            .execute(ChangeAccountPasswordCommand("correct-password-123", "new-password-123"))
        assertEquals(secrets.passwordHash("new-password-123"), state.accountRows.getValue("staff").passwordHash)
        assertEquals(secrets.passwordHash("new-password-123"), state.accountRows.getValue("agency").passwordHash)
        assertEquals(account.passwordHash, state.accountRows.getValue("admin").passwordHash)
        assertNotNull(state.sessionRows.getValue(session.id).revokedAt)
    }

    @Test fun `forgot password needs only the email and ignores legacy type and hotel hints`() {
        val useCase =
            ForgotPasswordService(
                transaction,
                state.accounts,
                state.identities,
                issuer,
                secrets,
                email,
                credentialPolicy,
                otpPolicy,
                clock,
                adminNetwork,
            )
        val first = useCase.execute(ForgotPasswordCommand(account.email))
        assertEquals(account.subject, state.challengeRows.getValue(first.challengeId).subject)
        for (type in listOf("STAFF", "HOTEL", "OWNER", "AGENCY")) {
            assertEquals(first, useCase.execute(ForgotPasswordCommand(account.email, "other-hotel", type)))
        }
        assertEquals(1, email.deliveries)
        assertEquals(1, state.challengeRows.size)
    }

    @Test fun `forgot password sends one code to the first available role of a multi role email in a fixed order`() {
        val owner = account.copy(subject = Subject(SubjectType.OWNER, "owner", null))
        val agency = account.copy(subject = Subject(SubjectType.AGENCY, "agency", null))
        val useCase =
            ForgotPasswordService(
                transaction,
                state.accounts,
                state.identities,
                issuer,
                secrets,
                email,
                credentialPolicy,
                otpPolicy,
                clock,
                adminNetwork,
            )
        state.accountRows[agency.subject.id] = agency
        state.accountRows[owner.subject.id] = owner.copy(active = false)
        val request = useCase.execute(ForgotPasswordCommand(account.email))
        assertEquals(account.subject, state.challengeRows.getValue(request.challengeId).subject)
        assertEquals(1, email.deliveries)
        state.accountRows[owner.subject.id] = owner
        state.challengeRows.clear()
        clock.now = clock.now.plusSeconds(61)
        val next = useCase.execute(ForgotPasswordCommand(account.email))
        assertEquals(owner.subject, state.challengeRows.getValue(next.challengeId).subject)
    }

    @Test fun `forgot password answers identically for unknown unavailable and known emails and Admin has its own namespace`() {
        val useCase =
            ForgotPasswordService(
                transaction,
                state.accounts,
                state.identities,
                issuer,
                secrets,
                email,
                credentialPolicy,
                otpPolicy,
                clock,
                adminNetwork,
            )
        val admin = account.copy(subject = Subject(SubjectType.ADMIN, "admin", null), email = "admin@example.test")
        state.accountRows[admin.subject.id] = admin
        val known = useCase.execute(ForgotPasswordCommand(account.email))
        val unknown = useCase.execute(ForgotPasswordCommand("unknown@example.test"))
        assertEquals(secrets.digest(otpPolicy.resetRequestMaterial("", account.email, clock.now)), known.challengeId)
        assertEquals(secrets.digest(otpPolicy.resetRequestMaterial("", "unknown@example.test", clock.now)), unknown.challengeId)
        assertEquals(1, state.challengeRows.size)
        state.accountRows["staff"] = account.copy(accommodationAvailable = false)
        clock.now = clock.now.plusSeconds(61)
        val unavailable = useCase.execute(ForgotPasswordCommand(account.email))
        assertEquals(secrets.digest(otpPolicy.resetRequestMaterial("", account.email, clock.now)), unavailable.challengeId)
        assertNull(state.challengeRows[unavailable.challengeId])
        // The Admin login is reached only by the Admin type; the email of a person never resolves to Admin and vice versa.
        val adminRequest = useCase.execute(ForgotPasswordCommand(admin.email, type = "ADMIN", viaAdminNetwork = true))
        assertEquals(admin.subject, state.challengeRows.getValue(adminRequest.challengeId).subject)
        assertNotEquals(
            adminRequest.challengeId,
            secrets.digest(otpPolicy.resetRequestMaterial("", admin.email, clock.now)),
        )
        val adminAsPerson = useCase.execute(ForgotPasswordCommand(admin.email))
        assertNull(state.challengeRows[adminAsPerson.challengeId])
    }

    @Test fun `request OTP is staff credential gated and wrong or unknown account cannot stage email`() {
        val useCase = RequestOtpService(transaction, authenticator, issuer, clock)
        assertThrows(IdentityAuthenticationException::class.java) {
            useCase.execute(RequestOtpCommand(account.email, "wrong", "hotel"))
        }
        assertThrows(IdentityAuthenticationException::class.java) {
            useCase.execute(RequestOtpCommand("unknown@example.test", "correct-password-123"))
        }
        assertEquals(0, email.deliveries)
        assertEquals(1, secrets.dummyVerifications)
        val result = useCase.execute(RequestOtpCommand(account.email, "correct-password-123"))
        assertEquals(ChallengePurpose.EMAIL_VERIFICATION, state.challengeRows.getValue(result.challengeId).purpose)
        assertEquals(account.subject, state.challengeRows.getValue(result.challengeId).subject)
        assertEquals(1, email.deliveries)
    }

    @Test fun `refresh replay commits family revocation but wrong secret cannot revoke another session`() {
        val original = seedSession()
        state.sessionRows[original.id] = original.rotate("next-jti", clock.now)
        state.sessionRows["next"] =
            sessionPolicy.issue(
                account,
                "next",
                "next-jti",
                original.familyId,
                secrets.digest("next-secret"),
                clock.now,
            )
        val useCase = RefreshIdentityService(transaction, state.accounts, state.sessions, sessions, secrets, clock, adminNetwork)
        assertThrows(IdentityAuthenticationException::class.java) { useCase.execute(RefreshIdentityCommand("jti.wrong")) }
        assertTrue(state.sessionRows.values.all { it.revokedAt == null })
        assertThrows(IdentityAuthenticationException::class.java) { useCase.execute(RefreshIdentityCommand("jti.secret")) }
        assertTrue(state.sessionRows.values.all { it.revokedAt != null })
        assertEquals(2, state.commits)
        assertEquals(0, state.rollbacks)
        assertEquals(listOf("account:lock", "session:lock", "account:lock", "session:lock"), state.events)
    }

    @Test fun `reset minute bucket timestamp is captured after account locking`() {
        state.afterAccountLock = { clock.now = clock.now.plusSeconds(31) }
        val useCase =
            ForgotPasswordService(
                transaction,
                state.accounts,
                state.identities,
                issuer,
                secrets,
                email,
                credentialPolicy,
                otpPolicy,
                clock,
                adminNetwork,
            )
        val result = useCase.execute(ForgotPasswordCommand(account.email, "hotel"))
        val expected = secrets.digest(otpPolicy.resetRequestMaterial("", account.email, clock.now))
        assertEquals(expected, result.challengeId)
        assertEquals(clock.now, state.challengeRows.getValue(expected).createdAt)
        assertTrue(
            state.challengeRows
                .getValue(expected)
                .resendAvailableAt
                .isAfter(clock.now),
        )
    }

    private fun requestAction(
        actor: Account = account,
        material: String = "hotel:target:revision:0",
        scope: ActionVerificationScope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
    ): String {
        state.accountRows[actor.subject.id] = actor
        return RequestActionVerificationService(transaction, state.accounts, issuer, email, otpPolicy, clock)
            .execute(
                RequestActionVerificationCommand(
                    actor.subject.type.name,
                    actor.subject.id,
                    actor.subject.accommodationId,
                    material,
                    scope = scope,
                ),
            ).challengeId
    }

    private fun consumeAction(
        id: String,
        code: String = "123456",
        actor: Account = account,
        material: String = "hotel:target:revision:0",
        scope: ActionVerificationScope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
    ) = ConsumeActionVerificationService(
        state,
        state.accounts,
        state.challenges,
        secrets,
        otpPolicy,
        clock,
    ).execute(
        ConsumeActionVerificationCommand(
            actor.subject.type.name,
            actor.subject.id,
            actor.subject.accommodationId,
            material,
            id,
            code,
            scope = scope,
        ),
    )

    @Test fun `Owner action OTP is scoped by action while identity remains global and OTP is one use`() {
        val owner = account.copy(subject = Subject(SubjectType.OWNER, "owner", null))
        val id = requestAction(owner)
        assertNull(
            state.challengeRows
                .getValue(id)
                .subject.accommodationId,
        )
        assertEquals(ChallengePurpose.ACTION_VERIFICATION, state.challengeRows.getValue(id).purpose)
        assertTrue(consumeAction(id, actor = owner).accepted)
        assertFalse(consumeAction(id, actor = owner).accepted)
    }

    @Test fun `action digest rejects changed payload revision scope and credential`() {
        for (material in listOf("other-hotel:target:revision:0", "hotel:other-target:revision:0", "hotel:target:revision:1")) {
            state.challengeRows.clear()
            secrets.codesGenerated = 0
            val id = requestAction()
            assertFalse(consumeAction(id, material = material).accepted)
            assertNotNull(state.challengeRows.getValue(id).invalidatedAt)
        }
        state.challengeRows.clear()
        secrets.codesGenerated = 0
        val id = requestAction()
        state.accountRows[account.subject.id] = account.copy(email = "changed@example.test")
        assertFalse(consumeAction(id).accepted)
        assertNotNull(state.challengeRows.getValue(id).invalidatedAt)
    }

    @Test fun `bad action OTP returns rejected outcome and persists five attempts with account first locking`() {
        val id = requestAction()
        state.events.clear()
        repeat(5) { assertFalse(consumeAction(id, "000000").accepted) }
        assertEquals(5, state.challengeRows.getValue(id).attemptCount)
        assertNotNull(state.challengeRows.getValue(id).invalidatedAt)
        assertEquals(listOf("account:lock", "otp:lock"), state.events.take(2))
        assertFalse(consumeAction(id).accepted)
    }

    @Test fun `successful action consume rolls back with outer business transaction failure`() {
        val id = requestAction()
        assertThrows(IllegalStateException::class.java) {
            state.execute {
                assertTrue(consumeAction(id).accepted)
                error("History insert failed")
            }
        }
        assertNull(state.challengeRows.getValue(id).consumedAt)
        assertTrue(consumeAction(id).accepted)
    }

    @Test fun `different actions get independent codes while same action reuses its pending challenge`() {
        val id = requestAction()
        assertEquals(id, requestAction())
        val otherMaterial = "hotel:other:suspend:active"
        val otherScope = ActionVerificationScope("property.accommodation.suspend", "hotel-b")
        val other = requestAction(material = otherMaterial, scope = otherScope)
        assertNotEquals(id, other)
        assertEquals(id, requestAction())
        assertEquals(other, requestAction(material = otherMaterial, scope = otherScope))
        assertEquals(2, email.deliveries)
        assertTrue(consumeAction(id).accepted)
        assertTrue(consumeAction(other, code = "123457", material = otherMaterial, scope = otherScope).accepted)
    }

    @Test fun `another actor cannot consume challenge or spend its attempt budget`() {
        val id = requestAction()
        val other = account.copy(subject = Subject(SubjectType.STAFF, "other", "hotel"))
        state.accountRows[other.subject.id] = other
        assertFalse(consumeAction(id, actor = other).accepted)
        assertEquals(0, state.challengeRows.getValue(id).attemptCount)
        assertNull(state.challengeRows.getValue(id).consumedAt)
    }

    @Test fun `action challenge expires exactly at lifetime and login OTP cannot be consumed as action`() {
        val id = requestAction()
        clock.now = clock.now.plusSeconds(600)
        assertFalse(consumeAction(id).accepted)
        seedChallenge()
        assertFalse(consumeAction("otp").accepted)
    }
}
