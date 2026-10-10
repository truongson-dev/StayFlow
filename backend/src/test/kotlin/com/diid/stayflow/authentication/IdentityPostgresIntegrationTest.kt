package com.diid.stayflow.authentication

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.adapter.inbound.web.AuthenticationController
import com.diid.stayflow.authentication.application.command.ActionVerificationScope
import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.command.RefreshIdentityCommand
import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RefreshIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.outbound.EmailDeliveryUnavailable
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.MACSigner
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import jakarta.servlet.http.Cookie
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockMultipartFile
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.handler
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.Date
import java.util.Random
import java.util.concurrent.Callable
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Explicit disposable PostgreSQL only: opt in with AUTH_TEST_DATABASE_URL/USERNAME/PASSWORD. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(IdentityPostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class IdentityPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val secrets: PasswordHasher,
        private val digester: SecretDigester,
        private val refreshUseCase: RefreshIdentityUseCase,
        private val clock: TestClock,
        private val mail: TestEmail,
        private val requestAction: RequestActionVerificationUseCase,
        private val consumeAction: ConsumeActionVerificationUseCase,
        private val work: IdentityUnitOfWork,
        private val authorize: com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase,
        private val applicationPushEnqueue: com.diid.stayflow.notification.application.port.inbound.EnqueueGuestWebPushUseCase,
    ) {
        companion object {
            private val accessKey = ByteArray(32) { 1 }
            private val guestKey = ByteArray(32) { 2 }
            private val pushKeys =
                java.security.KeyPairGenerator
                    .getInstance("EC")
                    .apply {
                        initialize(java.security.spec.ECGenParameterSpec("secp256r1"))
                    }.generateKeyPair()
            private val pushPublicKey =
                (pushKeys.public as java.security.interfaces.ECPublicKey).let { key ->
                    fun coordinate(value: java.math.BigInteger) =
                        value.toByteArray().takeLast(32).toByteArray().let {
                            ByteArray(32 - it.size) +
                                it
                        }
                    Base64.getUrlEncoder().withoutPadding().encodeToString(
                        byteArrayOf(4) + coordinate(key.w.affineX) + coordinate(key.w.affineY),
                    )
                }

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(accessKey) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(guestKey) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(guestKey) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test" }
                registry.add("notification.guest-web-push.enabled") { "true" }
                registry.add("notification.guest-web-push.vapid-public-key") { pushPublicKey }
                registry.add(
                    "notification.guest-web-push.vapid-private-key",
                ) { Base64.getEncoder().encodeToString(pushKeys.private.encoded) }
                registry.add("notification.guest-web-push.vapid-subject") { "mailto:test@example.test" }
                registry.add("notification.guest-web-push.encryption-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 7 }) }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
            }
        }

        class TestClock : Clock() {
            @Volatile var now: Instant = Instant.parse("2026-09-05T12:00:00Z")

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        class TestEmail : VerificationEmail {
            data class Delivery(
                val email: String,
                val name: String?,
                val purpose: ChallengePurpose,
                val code: String,
            )

            val deliveries = CopyOnWriteArrayList<Delivery>()
            var fail = false

            override fun send(
                email: String,
                name: String?,
                purpose: ChallengePurpose,
                code: String,
                expiresAt: Instant,
            ) {
                if (fail) throw EmailDeliveryUnavailable()
                deliveries += Delivery(email, name, purpose, code)
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun testClock() = TestClock()

            @Bean @Primary
            fun testEmail() = TestEmail()

            // Real validation and encryption; replace only DNS so the suite never depends on external provider availability.
            @Bean @Primary
            fun testPushSecrets(): com.diid.stayflow.notification.application.port.outbound.GuestWebPushSecretsPort =
                com.diid.stayflow.notification.adapter.outbound.security.AesGcmGuestWebPushSecrets(
                    ByteArray(32) { 7 },
                    com.diid.stayflow.notification.adapter.outbound.webpush.GuestWebPushValidator {
                        arrayOf(java.net.InetAddress.getByAddress(byteArrayOf(8, 8, 8, 8)))
                    },
                )
        }

        @BeforeEach fun seed() {
            clock.now = Instant.parse("2026-09-05T12:00:00Z")
            jdbc.execute("TRUNCATE auth_user_onboarding")
            mail.deliveries.clear()
            mail.fail = false
            // Delivery routing deliberately outlives device deletion; reset its independent history between tests.
            jdbc.execute("TRUNCATE notification_guest_web_push_deliveries")
            jdbc.execute(
                "TRUNCATE accommodation_owner, agency_organizations, agency_accounts, admins, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE",
            )
            val hash = secrets.passwordHash("correct-password-123")
            jdbc.update(
                """insert into accommodation_owner(id,email,login_identity_id,name,phone,is_active,created_at,updated_at)
            values ('owner','owner@example.test',?,'Owner','0909000111',true,now(),now())""",
                LoginIdentityFixture.forEmail(jdbc, "owner@example.test", hash),
            )
            for (scope in listOf("hotel-a", "hotel-b")) {
                jdbc.update(
                    """insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at)
                values (?,'owner',?,?,'test-accommodation','active','EXTERNAL',now(),now())""",
                    scope,
                    scope,
                    scope,
                )
            }
            jdbc.update(
                """insert into accommodation_staffs(id,accommodation_id,email,name,phone,is_active,
            role_codes,permission_codes,created_at,updated_at) values
            ('staff','hotel-a','staff@example.test','Staff','0909000222',true,ARRAY[]::text[],ARRAY[]::text[],now(),now())""",
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) values ('staff','hotel-a',?,now(),now())",
                LoginIdentityFixture.forStaff(jdbc, "staff", hash),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) values ('staff','hotel-a',0,now(),now())",
            )
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('staff','hotel-a','receptionist')",
            )
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('staff','hotel-a','property.room.read')",
            )
            jdbc.update(
                """insert into floors(id,accommodation_id,code,name,created_at,updated_at)
            values ('floor','hotel-a','F','Floor',now(),now())""",
            )
            jdbc.update(
                """insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at)
            values ('status','hotel-a','READY','Status',now(),now())""",
            )
            jdbc.update(
                """insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,created_at,updated_at)
            values ('type','hotel-a','T','Type',1,0,2,0,now(),now())""",
            )
            jdbc.update(
                """insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at)
            values ('room','hotel-a','R','type','floor','status',now(),now())""",
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code) select 'GUEST_QR','reservation', id, ?, accommodation_id, 'TEST0001' from rooms where id = 'room'",
                java.sql.Timestamp.from(clock.now.plusSeconds(7200)),
            )
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
        }

        private fun resolveConsole(
            email: String,
            password: String = "correct-password-123",
            status: Int = 200,
        ) = post(
            "console/accounts/resolve",
            mapOf("email" to email, "password" to password),
            status,
            com.diid.stayflow.authentication.adapter.inbound.web.ConsoleAccountsController::class.java,
        )

        /** An Agency account signs in through the login identity of its email, which it shares with any other role there. */
        private fun agencyAccount(
            id: String,
            email: String,
            password: String = "correct-password-123",
        ) {
            jdbc.update(
                "insert into agency_accounts(id,name,email,created_at,updated_at) values (?,'Agency',?,now(),now())",
                id,
                email,
            )
            jdbc.update(
                "insert into auth_agency_credentials(agency_account_id,login_identity_id,created_at,updated_at) values (?,?,now(),now())",
                id,
                LoginIdentityFixture.forEmail(jdbc, email, secrets.passwordHash(password)),
            )
        }

        private fun agencyMembership(accountId: String) {
            jdbc.update(
                "insert into agency_organizations(id,name,email,is_active,created_at,updated_at) " +
                    "select id,name,email,is_active,created_at,updated_at from agency_accounts where id=?",
                accountId,
            )
            jdbc.update(
                "insert into agency_memberships(id,organization_id,account_id,is_administrator,role_code,joined_at) " +
                    "values (?,?,?,true,'ADMINISTRATOR',now())",
                "membership:$accountId",
                accountId,
                accountId,
            )
        }

        private fun consoleAgency(
            email: String,
            password: String = "correct-password-123",
        ) {
            agencyAccount("console-agency", email, password)
            agencyMembership("console-agency")
        }

        private fun roleTypes(result: JsonNode) = result["roles"].map { it["type"].asText() }

        @Test fun `console resolves normalized Owner Staff and Agency with their context without sending OTP or creating sessions`() {
            consoleAgency("agency@example.test")
            jdbc.update("update accommodations set name='Hotel A' where id='hotel-a'")
            jdbc.update("update agency_organizations set name='Agency Org' where id='console-agency'")
            for ((email, type) in listOf(
                " OWNER@EXAMPLE.TEST " to "OWNER",
                "staff@example.test" to "STAFF",
                "agency@example.test" to "AGENCY",
            )) {
                val result = resolveConsole(email)
                assertEquals(listOf(type), roleTypes(result))
                assertEquals(setOf("roles"), result.fieldNames().asSequence().toSet())
                assertEquals(
                    setOf("type", "hotelName", "otherHotelCount", "agencyName", "staffRoleCodes"),
                    result["roles"][0].fieldNames().asSequence().toSet(),
                )
            }
            val owner = resolveConsole("owner@example.test")["roles"][0]
            assertEquals("Hotel A", owner["hotelName"].asText())
            assertEquals(1, owner["otherHotelCount"].asInt())
            val staff = resolveConsole("staff@example.test")["roles"][0]
            assertEquals("Hotel A", staff["hotelName"].asText())
            assertEquals(listOf("receptionist"), staff["staffRoleCodes"].map { it.asText() })
            val agency = resolveConsole("agency@example.test")["roles"][0]
            assertEquals("Agency Org", agency["agencyName"].asText())
            assertTrue(mail.deliveries.isEmpty())
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_challenges", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_refresh_sessions", Int::class.java))
        }

        @Test fun `console offers every role of the one shared password and the selected OTP establishes only that account`() {
            consoleAgency("owner@example.test")
            assertEquals(listOf("OWNER", "AGENCY"), roleTypes(resolveConsole("owner@example.test")))
            assertTrue(mail.deliveries.isEmpty())
            val signedIn = signIn(mapOf("type" to "AGENCY", "email" to "owner@example.test", "password" to "correct-password-123"))
            assertEquals("AGENCY", me(signedIn["accessToken"].asText())["type"].asText())
            // One email has one password: a different one offers no role at all, instead of a different subset.
            assertEquals("AUTHENTICATION_FAILED", resolveConsole("owner@example.test", "different-password", 401)["code"].asText())
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from auth_login_identities where email='owner@example.test'", Int::class.java),
            )
        }

        @Test fun `console supports Staff Agency choice and does not offer inactive or suspended staff`() {
            consoleAgency("staff@example.test")
            assertEquals(listOf("AGENCY", "STAFF"), roleTypes(resolveConsole("staff@example.test")))
            jdbc.update("update accommodations set status='suspended' where id='hotel-a'")
            assertEquals(listOf("AGENCY"), roleTypes(resolveConsole("staff@example.test")))
            jdbc.update("update authorization_staff_roles set role_code='manager' where staff_id='staff'")
            assertEquals(listOf("AGENCY", "STAFF"), roleTypes(resolveConsole("staff@example.test")))
            jdbc.update("update accommodation_staffs set is_active=false where id='staff'")
            assertEquals(listOf("AGENCY"), roleTypes(resolveConsole("staff@example.test")))
            jdbc.update("update agency_accounts set is_active=false where id='console-agency'")
            assertEquals("AUTHENTICATION_FAILED", resolveConsole("staff@example.test", status = 401)["code"].asText())
        }

        @Test fun `console validates malformed email and credential lengths at the boundary`() {
            resolveConsole("invalid-email", status = 400)
            resolveConsole("", status = 400)
            resolveConsole("owner@example.test", "", 400)
            resolveConsole("owner@example.test", "x".repeat(129), 400)
            assertTrue(mail.deliveries.isEmpty())
        }

        @Test fun `console rejects absent wrong and Admin-only credentials uniformly and rechecks selection availability`() {
            resetLinkAdmin()
            for (email in listOf("absent@example.test", "owner@example.test")) {
                assertEquals("AUTHENTICATION_FAILED", resolveConsole(email, "wrong-password", 401)["code"].asText())
            }
            // Admin credential can only be used through the explicit Admin entrance.
            jdbc.update("update admins set email='admin-only@example.test' where id='reset-link-admin'")
            assertEquals("AUTHENTICATION_FAILED", resolveConsole("admin-only@example.test", status = 401)["code"].asText())
            assertEquals(listOf("OWNER"), roleTypes(resolveConsole("owner@example.test")))
            val delivered = mail.deliveries.size
            jdbc.update("update accommodation_owner set is_active=false where id='owner'")
            post("otp/request", mapOf("type" to "OWNER", "email" to "owner@example.test", "password" to "correct-password-123"), 401)
            assertEquals(delivered, mail.deliveries.size)
            resolveConsole("owner@example.test", status = 401)
        }

        private fun resetLinkAdmin(): String {
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values ('reset-link-admin','Admin','admin@example.test',?,'test-only',now(),now())",
                secrets.passwordHash("correct-password-123"),
            )
            return signIn(
                mapOf("type" to "ADMIN", "email" to "admin@example.test", "password" to "correct-password-123"),
            )["accessToken"].asText()
        }

        private fun requestResetLink(
            access: String,
            expected: Int = 202,
        ) {
            val response =
                mvc
                    .perform(
                        post("/api/authentication/owners/owner/password-reset-link").header("Authorization", "Bearer $access"),
                    ).andReturn()
                    .response
            assertEquals(expected, response.status)
            if (expected == 202) assertTrue(response.contentAsString.isEmpty())
        }

        private fun consumeResetLink(
            token: String,
            expected: Int = 204,
            password: String = "new-owner-password-456",
        ): MockHttpServletResponse {
            val response =
                mvc
                    .perform(
                        post("/api/authentication/reset-password-by-link").contentType(MediaType.APPLICATION_JSON).content(
                            json.writeValueAsBytes(
                                mapOf("token" to token, "password" to password),
                            ),
                        ),
                    ).andReturn()
                    .response
            assertEquals(expected, response.status)
            return response
        }

        @Test fun ownerResetLinkPreservesCredentialsUntilConsumedAndAppliesToEveryRoleOfTheEmail() {
            agencyAccount("reset-agency", "owner@example.test")
            agencyMembership("reset-agency")
            val owner = signIn(credentials("OWNER"))
            val agency = signIn(mapOf("type" to "AGENCY", "email" to "owner@example.test", "password" to "correct-password-123"))
            val staff = signIn(credentials())
            val admin = resetLinkAdmin()
            val before = ownerPasswordHash()
            requestResetLink(admin)
            val delivery = mail.deliveries.last()
            assertEquals("owner@example.test", delivery.email)
            assertEquals(ChallengePurpose.PASSWORD_RESET_LINK, delivery.purpose)
            val token = delivery.code
            assertEquals(43, token.length)
            val row =
                jdbc.queryForMap(
                    "select id,secret_hash,expires_at,created_at from auth_challenges where purpose='PASSWORD_RESET_LINK'",
                )
            assertFalse(row.values.any { it.toString().contains(token) })
            assertEquals(before, ownerPasswordHash())
            me(owner["accessToken"].asText())
            assertEquals(204, consumeResetLink(token).status)
            consumeResetLink(token, 401)
            // A used link no longer holds the resend cooldown; the Admin can send a fresh one at once.
            requestResetLink(admin)
            assertNotEquals(token, mail.deliveries.last().code)
            me(owner["accessToken"].asText(), 401)
            post("refresh", mapOf("token" to owner["refreshToken"].asText()), 401)
            // The Agency account of the same email shares the one password, so it loses its session with the Owner's.
            me(agency["accessToken"].asText(), 401)
            post("refresh", mapOf("token" to agency["refreshToken"].asText()), 401)
            me(staff["accessToken"].asText())
            me(admin)
            signIn(credentials("OWNER", password = "correct-password-123"), 401)
            signIn(credentials("OWNER", password = "new-owner-password-456"))
            signIn(mapOf("type" to "AGENCY", "email" to "owner@example.test", "password" to "correct-password-123"), 401)
            signIn(mapOf("type" to "AGENCY", "email" to "owner@example.test", "password" to "new-owner-password-456"))
        }

        private fun ownerPasswordHash() =
            jdbc.queryForObject(
                "select i.password_hash from auth_login_identities i " +
                    "join accommodation_owner o on o.login_identity_id=i.id where o.id='owner'",
                String::class.java,
            )

        @Test fun ownerResetLinkRejectsNonAdminAndRateLimitsWithoutRevokingSessions() {
            val owner = signIn(credentials("OWNER"))["accessToken"].asText()
            val staff = signIn()["accessToken"].asText()
            requestResetLink(owner, 403)
            requestResetLink(staff, 403)
            agencyAccount("reset-agency", "agency@example.test")
            agencyMembership("reset-agency")
            val agency =
                signIn(
                    mapOf("type" to "AGENCY", "email" to "agency@example.test", "password" to "correct-password-123"),
                )["accessToken"].asText()
            requestResetLink(agency, 403)
            val anonymous = mvc.perform(post("/api/authentication/owners/owner/password-reset-link")).andReturn().response
            assertEquals(401, anonymous.status)
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from auth_challenges where purpose='PASSWORD_RESET_LINK'", Int::class.java),
            )
            val admin = resetLinkAdmin()
            requestResetLink(admin)
            val count = mail.deliveries.size
            requestResetLink(admin, 429)
            assertEquals(count, mail.deliveries.size)
            me(owner)
        }

        @Test fun ownerResetLinkExpiresReplacesAndBindsToEmailAndPassword() {
            val admin = resetLinkAdmin()
            requestResetLink(admin)
            val original = mail.deliveries.last().code
            clock.now = clock.now.plusSeconds(60)
            requestResetLink(admin)
            val replacement = mail.deliveries.last().code
            consumeResetLink(original, 401)
            consumeResetLink(replacement, 400, "short")
            // An invalid new password must not consume the otherwise usable link.
            consumeResetLink(replacement)
            clock.now = clock.now.plusSeconds(60)
            requestResetLink(admin)
            val expired = mail.deliveries.last().code
            clock.now = clock.now.plusSeconds(15 * 60)
            consumeResetLink(expired, 401)
            val renewedAdmin =
                signIn(
                    mapOf("type" to "ADMIN", "email" to "admin@example.test", "password" to "correct-password-123"),
                )["accessToken"].asText()
            requestResetLink(renewedAdmin)
            val changedEmail = mail.deliveries.last().code
            work.execute {
                jdbc.execute("select lock_login_identity_emails(ARRAY['owner@example.test','changed@example.test'])")
                jdbc.update("update accommodation_owner set email='changed@example.test' where id='owner'")
            }
            consumeResetLink(changedEmail, 401)
            clock.now = clock.now.plusSeconds(60)
            requestResetLink(renewedAdmin)
            val changedPassword = mail.deliveries.last().code
            jdbc.update(
                "update auth_login_identities set password_hash=? where id=(select login_identity_id from accommodation_owner where id='owner')",
                secrets.passwordHash("other-password-789"),
            )
            consumeResetLink(changedPassword, 401)
        }

        @Test fun ownerResetLinkConcurrentConsumptionSucceedsOnlyOnce() {
            requestResetLink(resetLinkAdmin())
            val token = mail.deliveries.last().code
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val calls =
                    (1..2).map {
                        executor.submit(
                            Callable {
                                start.await()
                                mvc
                                    .perform(
                                        post("/api/authentication/reset-password-by-link").contentType(MediaType.APPLICATION_JSON).content(
                                            json.writeValueAsBytes(
                                                mapOf("token" to token, "password" to "new-owner-password-456"),
                                            ),
                                        ),
                                    ).andReturn()
                                    .response.status
                            },
                        )
                    }
                start.countDown()
                assertEquals(listOf(204, 401), calls.map { it.get(20, TimeUnit.SECONDS) }.sorted())
                assertEquals(
                    1,
                    jdbc.queryForObject(
                        "select count(*) from auth_challenges where purpose='PASSWORD_RESET_LINK' and consumed_at is not null",
                        Int::class.java,
                    ),
                )
            } finally {
                executor.shutdownNow()
            }
        }

        @Test fun ownerResetLinkCannotBeUsedAsOtpAndPasswordChangesInvalidateLinks() {
            val owner = signIn(credentials("OWNER"))["accessToken"].asText()
            val admin = resetLinkAdmin()
            requestResetLink(admin)
            val token = mail.deliveries.last().code
            val id = jdbc.queryForObject("select id from auth_challenges where purpose='PASSWORD_RESET_LINK'", String::class.java)
            post("reset-password", mapOf("challengeId" to id, "code" to "123456", "password" to "other-password-789"), 401)
            val response =
                mvc
                    .perform(
                        put(
                            "/api/authentication/password",
                        ).header("Authorization", "Bearer $owner").contentType(MediaType.APPLICATION_JSON).content(
                            json.writeValueAsBytes(
                                mapOf("currentPassword" to "correct-password-123", "newPassword" to "other-password-789"),
                            ),
                        ),
                    ).andReturn()
                    .response
            assertEquals(204, response.status)
            consumeResetLink(token, 401)
        }

        @Test fun deactivatingOwnerRejectsOwnerAccessAndResetWithoutSuspendingHotelsOrStaff() {
            val owner = signIn(credentials("OWNER"))
            val staff = signIn()
            val admin = resetLinkAdmin()
            requestResetLink(admin)
            val token = mail.deliveries.last().code
            changeOwnerStatus(admin, false)
            me(owner["accessToken"].asText(), 401)
            post("refresh", mapOf("token" to owner["refreshToken"].asText()), 401)
            signIn(credentials("OWNER"), 401)
            consumeResetLink(token, 401)
            requestResetLink(admin, 404)
            me(staff["accessToken"].asText())
            me(guestToken())
            assertEquals(
                2,
                jdbc.queryForObject("select count(*) from accommodations where owner_id='owner' and status='active'", Int::class.java),
            )
            assertTrue(jdbc.queryForObject("select is_active from accommodation_staffs where id='staff'", Boolean::class.java)!!)
        }

        @Test fun resetLinkEmailFailureRollsBackIssuance() {
            val admin = resetLinkAdmin()
            requestResetLink(admin)
            val first = mail.deliveries.last().code
            clock.now = clock.now.plusSeconds(60)
            mail.fail = true
            requestResetLink(admin, 503)
            mail.fail = false
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from auth_challenges where purpose='PASSWORD_RESET_LINK'", Int::class.java),
            )
            consumeResetLink(first)
        }

        @Test fun disablingOwnerRacingWithResetLeavesNoUsableSessionOrLink() {
            val admin = resetLinkAdmin()
            val owner = signIn(credentials("OWNER"))
            requestResetLink(admin)
            val token = mail.deliveries.last().code
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val reset =
                    executor.submit<Int> {
                        start.await()
                        mvc
                            .perform(
                                post("/api/authentication/reset-password-by-link")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(json.writeValueAsBytes(mapOf("token" to token, "password" to "new-owner-password-456"))),
                            ).andReturn()
                            .response.status
                    }
                val disable =
                    executor.submit {
                        start.await()
                        changeOwnerStatus(admin, false)
                    }
                start.countDown()
                assertTrue(reset.get(20, TimeUnit.SECONDS) in setOf(204, 401))
                disable.get(20, TimeUnit.SECONDS)
                assertFalse(jdbc.queryForObject("select is_active from accommodation_owner where id='owner'", Boolean::class.java)!!)
                changeOwnerStatus(admin, true)
                me(owner["accessToken"].asText(), 401)
                consumeResetLink(token, 401)
                me(guestToken())
            } finally {
                executor.shutdownNow()
            }
        }

        private fun changeOwnerStatus(
            access: String,
            active: Boolean,
            expected: Int = 204,
        ) {
            val response =
                mvc
                    .perform(
                        put("/api/authentication/owners/owner/status")
                            .header("Authorization", "Bearer $access")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsBytes(mapOf("active" to active))),
                    ).andReturn()
                    .response
            assertEquals(expected, response.status)
        }

        @Test fun ownerDisableRevokesSessionsWithoutCascading() {
            agencyAccount("reset-agency", "owner@example.test")
            agencyMembership("reset-agency")
            val owner = signIn(credentials("OWNER"))
            val second = signIn(credentials("OWNER"))
            val agency = signIn(mapOf("type" to "AGENCY", "email" to "owner@example.test", "password" to "correct-password-123"))
            val staff = signIn()
            val admin = resetLinkAdmin()
            requestResetLink(admin)
            val token = mail.deliveries.last().code
            changeOwnerStatus(admin, false)
            changeOwnerStatus(admin, false)
            val state =
                mvc
                    .perform(
                        get("/api/authentication/owners/owner/status").header("Authorization", "Bearer $admin"),
                    ).andReturn()
                    .response
            assertEquals(200, state.status)
            assertFalse(json.readTree(state.contentAsString)["active"].asBoolean())
            me(owner["accessToken"].asText(), 401)
            me(second["accessToken"].asText(), 401)
            changeOwnerStatus(admin, true)
            changeOwnerStatus(admin, true)
            // Re-enabling never makes old credentials for sessions or actions valid again.
            me(owner["accessToken"].asText(), 401)
            me(second["accessToken"].asText(), 401)
            post("refresh", mapOf("token" to owner["refreshToken"].asText()), 401)
            consumeResetLink(token, 401)
            signIn(credentials("OWNER"))
            me(agency["accessToken"].asText())
            me(staff["accessToken"].asText())
            me(guestToken())
            assertEquals(
                2,
                jdbc.queryForObject("select count(*) from accommodations where owner_id='owner' and status='active'", Int::class.java),
            )
        }

        @Test fun ownerStatusAdministrationRejectsOtherActorsUnknownOwnerAndInvalidInput() {
            val owner = signIn(credentials("OWNER"))["accessToken"].asText()
            val staff = signIn()["accessToken"].asText()
            changeOwnerStatus(owner, false, 403)
            changeOwnerStatus(staff, false, 403)
            val admin = resetLinkAdmin()
            assertEquals(
                401,
                mvc
                    .perform(
                        put(
                            "/api/authentication/owners/owner/status",
                        ).contentType(MediaType.APPLICATION_JSON).content("{\"active\":false}"),
                    ).andReturn()
                    .response.status,
            )
            assertEquals(
                403,
                mvc
                    .perform(
                        get("/api/authentication/owners/owner/status").header("Authorization", "Bearer $owner"),
                    ).andReturn()
                    .response.status,
            )
            assertEquals(
                404,
                mvc
                    .perform(
                        put(
                            "/api/authentication/owners/missing/status",
                        ).header("Authorization", "Bearer $admin").contentType(MediaType.APPLICATION_JSON).content("{\"active\":false}"),
                    ).andReturn()
                    .response.status,
            )
            assertEquals(
                400,
                mvc
                    .perform(
                        put(
                            "/api/authentication/owners/owner/status",
                        ).header("Authorization", "Bearer $admin").contentType(MediaType.APPLICATION_JSON).content("{}"),
                    ).andReturn()
                    .response.status,
            )
            me(owner)
        }

        @Test fun resetLinkRejectsTamperingWithoutConsumingValidLink() {
            consumeResetLink("not-a-token", 400)
            consumeResetLink("A".repeat(43), 401)
            val admin = resetLinkAdmin()
            assertEquals(
                404,
                mvc
                    .perform(
                        post("/api/authentication/owners/missing/password-reset-link").header("Authorization", "Bearer $admin"),
                    ).andReturn()
                    .response.status,
            )
            requestResetLink(admin)
            val token = mail.deliveries.last().code
            val tampered = (if (token.first() == 'A') "B" else "A") + token.drop(1)
            consumeResetLink(tampered, 401)
            consumeResetLink(token)
        }

        private fun post(
            path: String,
            body: Any,
            expected: Int = 200,
            controller: Class<*> = AuthenticationController::class.java,
        ): JsonNode {
            val result =
                mvc
                    .perform(
                        post("/api/authentication/$path")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsBytes(body)),
                    ).andExpect(handler().handlerType(controller))
                    .andReturn()
                    .response
            assertEquals(expected, result.status, "HTTP $path: ${result.contentAsString}")
            val bodyResult = if (result.contentAsString.isEmpty()) json.nullNode() else json.readTree(result.contentAsString)
            return bodyResult
        }

        private fun credentials(
            type: String = "STAFF",
            scope: String? = null,
            password: String = "correct-password-123",
        ) = mapOf(
            "type" to type,
            "email" to
                if (type ==
                    "OWNER"
                ) {
                    "owner@example.test"
                } else {
                    "staff@example.test"
                },
            "password" to password,
            "accommodationId" to scope,
        )

        /** Password sign-in always proves an email OTP; each sign-in starts after the previous code's resend cooldown. */
        private fun signIn(
            input: Map<String, Any?> = credentials(),
            expected: Int = 200,
        ): JsonNode {
            clock.now = clock.now.plus(OtpChallengePolicy.RESEND_COOLDOWN)
            val requested = post("otp/request", input, expected)
            if (expected != 200) return requested
            val challenge =
                mapOf<String, Any>("challengeId" to requested["challengeId"].asText(), "code" to mail.deliveries.last().code)
            return post("otp/verify", challenge)
        }

        private fun me(
            token: String,
            expected: Int = 200,
        ): JsonNode {
            val result = mvc.perform(get("/api/authentication/me").header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(expected, result.status, result.contentAsString)
            return json.readTree(result.contentAsString)
        }

        private fun shiftRequest(
            path: String,
            token: String,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            val request =
                if (body == null && path.isEmpty()) {
                    get("/api/staff/accommodations/hotel-a/work-shifts/current")
                } else {
                    post("/api/staff/accommodations/hotel-a/work-shifts/current$path")
                }
            request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val result = mvc.perform(request).andReturn().response
            assertEquals(expected, result.status, result.contentAsString)
            return json.readTree(result.contentAsString)
        }

        @Test fun `onboarding API authenticates the caller and cannot select another account`() {
            val path = "/api/authentication/me/onboarding/CONSOLE"
            assertEquals(
                401,
                mvc
                    .perform(get(path))
                    .andReturn()
                    .response.status,
            )
            assertEquals(
                401,
                mvc
                    .perform(put(path).queryParam("outcome", "SKIPPED"))
                    .andReturn()
                    .response.status,
            )
            val guest = guestToken()
            assertEquals(
                401,
                mvc
                    .perform(get(path).header("Authorization", "Bearer $guest"))
                    .andReturn()
                    .response.status,
            )
            assertEquals(
                401,
                mvc
                    .perform(
                        put(path)
                            .header("Authorization", "Bearer $guest")
                            .queryParam("outcome", "SKIPPED"),
                    ).andReturn()
                    .response.status,
            )
            val staff = signIn()["accessToken"].asText()
            val owner = signIn(credentials("OWNER"))["accessToken"].asText()
            val first = mvc.perform(get(path).header("Authorization", "Bearer $staff")).andReturn().response
            assertEquals(200, first.status)
            assertEquals("no-store", first.getHeader("Cache-Control"))
            assertFalse(json.readTree(first.contentAsString)["seen"].asBoolean())
            assertEquals(
                204,
                mvc
                    .perform(
                        put(path)
                            .header("Authorization", "Bearer $staff")
                            .queryParam("outcome", "SKIPPED")
                            .queryParam("subjectId", "owner"),
                    ).andReturn()
                    .response.status,
            )
            val staffAfter = mvc.perform(get(path).header("Authorization", "Bearer $staff")).andReturn().response
            assertTrue(json.readTree(staffAfter.contentAsString)["seen"].asBoolean())
            assertEquals(
                204,
                mvc
                    .perform(
                        put(path).header("Authorization", "Bearer $staff").queryParam("outcome", "COMPLETED"),
                    ).andReturn()
                    .response.status,
            )
            assertEquals("SKIPPED", jdbc.queryForObject("SELECT outcome FROM auth_user_onboarding", String::class.java))
            val mobile =
                mvc
                    .perform(
                        get("/api/authentication/me/onboarding/MOBILE").header("Authorization", "Bearer $staff"),
                    ).andReturn()
                    .response
            assertFalse(json.readTree(mobile.contentAsString)["seen"].asBoolean())
            assertEquals(
                400,
                mvc
                    .perform(put(path).header("Authorization", "Bearer $staff"))
                    .andReturn()
                    .response.status,
            )
            val ownerAfter = mvc.perform(get(path).header("Authorization", "Bearer $owner")).andReturn().response
            assertFalse(json.readTree(ownerAfter.contentAsString)["seen"].asBoolean())
            assertEquals(
                400,
                mvc
                    .perform(
                        get("/api/authentication/me/onboarding/PWA").header("Authorization", "Bearer $staff"),
                    ).andReturn()
                    .response.status,
            )
            assertEquals(
                400,
                mvc
                    .perform(put(path).header("Authorization", "Bearer $staff").queryParam("outcome", "STARTED"))
                    .andReturn()
                    .response.status,
            )
            assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM auth_user_onboarding", Int::class.java))
        }

        @Test fun `the verification mail logo is a public cacheable image`() {
            val response = mvc.perform(get("/api/authentication/mail/stayflow-logo.png")).andReturn().response
            assertEquals(200, response.status)
            assertEquals("image/png", response.contentType)
            assertTrue(response.getHeader("Cache-Control").orEmpty().contains("public"))
            assertTrue(response.contentAsByteArray.size > 1000)
        }

        @Test fun `persistent receptionist login starts no shift and can refresh after long inactivity`() {
            val initial = signIn()
            val access = initial["accessToken"].asText()
            assertEquals("AUTHENTICATED", initial["status"].asText())
            assertFalse(initial.has("workShift"))
            assertEquals(0, jdbc.queryForObject("select count(*) from staff_work_shifts", Int::class.java))
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from auth_refresh_sessions",
                    Int::class.java,
                ),
            )
            me(access)
            assertTrue(shiftRequest("", access)["shift"].isNull)
            val signedIn = me(access)["signedInAt"].asText()
            clock.now = clock.now.plus(Duration.ofDays(400))
            me(access, 401)
            val renewed = post("refresh", mapOf("token" to initial["refreshToken"].asText()))
            assertFalse(renewed.has("workShift"))
            assertEquals(signedIn, me(renewed["accessToken"].asText())["signedInAt"].asText())
        }

        @Test fun `starting resuming and stopping duty neither requests OTP nor ends persistent login`() {
            val login = signIn()
            val access = login["accessToken"].asText()
            val started = shiftRequest("/start", access, mapOf("durationHours" to 4))
            val id = started["shift"]["id"].asText()
            assertEquals(id, shiftRequest("", access)["shift"]["id"].asText())
            shiftRequest("/start", access, mapOf("durationHours" to 8), 409)
            assertEquals(id, shiftRequest("/start", access, mapOf("resume" to true))["shift"]["id"].asText())
            val stopped = shiftRequest("/stop", access)
            assertFalse(stopped["endedAt"].isNull)
            me(access)
            val renewed = post("refresh", mapOf("token" to login["refreshToken"].asText()))
            val newAccess = renewed["accessToken"].asText()
            me(newAccess)
            assertTrue(shiftRequest("", newAccess)["shift"].isNull)
            shiftRequest("/start", newAccess, mapOf("durationHours" to 8))
            assertEquals(1, mail.deliveries.size)
            assertEquals(2, jdbc.queryForObject("select count(*) from staff_work_shifts", Int::class.java))
        }

        @Test fun `logout revokes persistent token family while preserving the staff work shift`() {
            val login = signIn()
            val access = login["accessToken"].asText()
            val id = shiftRequest("/start", access, mapOf("durationHours" to 4))["shift"]["id"].asText()
            val next = post("refresh", mapOf("token" to login["refreshToken"].asText()))
            // Requests which began before rotation may finish using an unexpired access JWT.
            me(access)
            assertEquals(
                204,
                mvc
                    .perform(post("/api/authentication/sign-out").header("Authorization", "Bearer $access"))
                    .andReturn()
                    .response.status,
            )
            me(access, 401)
            me(next["accessToken"].asText(), 401)
            post("refresh", mapOf("token" to next["refreshToken"].asText()), 401)
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from staff_work_shifts where id=? and ended_at is null", Int::class.java, id),
            )
        }

        private fun requestChallenge(purpose: String): Pair<String, String> {
            val response =
                if (purpose == "reset") {
                    post("forgot-password", mapOf("email" to "staff@example.test"), 202)
                } else {
                    post("email-verification/request", credentials())
                }
            // Random opaque IDs can incidentally contain the six OTP digits; check the HTTP contract instead.
            assertEquals(setOf("challengeId"), response.fieldNames().asSequence().toSet())
            assertNotEquals(mail.deliveries.last().code, response["challengeId"].asText())
            return response["challengeId"].asText() to mail.deliveries.last().code
        }

        @Test fun `operational grants need live duty while reads and persistent identity survive its deadline`() {
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('staff','hotel-a','property.room.update')",
            )
            val login = signIn()

            fun allowed(permission: String) =
                authorize.execute(
                    com.diid.stayflow.authorization.application.query.AuthorizeActionQuery(
                        com.diid.stayflow.authorization.application.query
                            .AuthorizationActorContext("STAFF", "staff", "hotel-a"),
                        permission,
                        "hotel-a",
                    ),
                )
            assertTrue(allowed("property.room.read").allowed)
            assertEquals("WORK_SHIFT_REQUIRED", allowed("property.room.update").code)
            shiftRequest("/start", login["accessToken"].asText(), mapOf("durationHours" to 4))
            assertTrue(allowed("property.room.update").allowed)
            clock.now = clock.now.plusSeconds(4 * 3600)
            assertTrue(allowed("property.room.read").allowed)
            assertEquals("WORK_SHIFT_REQUIRED", allowed("property.room.update").code)
            val renewed = post("refresh", mapOf("token" to login["refreshToken"].asText()))
            me(renewed["accessToken"].asText())
            jdbc.update("update accommodation_staffs set is_active=false where id='staff'")
            me(renewed["accessToken"].asText(), 401)
            post("refresh", mapOf("token" to renewed["refreshToken"].asText()), 401)
        }

        @Test fun `me reports when the sign-in happened and refreshing tokens keeps it`() {
            // signIn() first moves the clock past the OTP resend cooldown; the session starts when the code is verified.
            val tokens = signIn()
            val signedIn = clock.now
            assertEquals(signedIn, Instant.parse(me(tokens["accessToken"].asText())["signedInAt"].asText()))
            clock.now = clock.now.plusSeconds(120)
            val refreshed = post("refresh", mapOf("token" to tokens["refreshToken"].asText()))
            assertEquals(signedIn, Instant.parse(me(refreshed["accessToken"].asText())["signedInAt"].asText()))
            val again = signIn()
            assertEquals(clock.now, Instant.parse(me(again["accessToken"].asText())["signedInAt"].asText()))
        }

        @Test fun `typed and HOTEL recovery share a usable OTP through HTTP in both directions`() {
            for (type in listOf("OWNER", "STAFF")) {
                val address = if (type == "OWNER") "owner@example.test" else "staff@example.test"
                for (modes in listOf(listOf(type, "HOTEL"), listOf("HOTEL", type))) {
                    clock.now = clock.now.plusSeconds(61)
                    val before = mail.deliveries.size
                    val first = post("forgot-password", mapOf("type" to modes[0], "email" to address), 202)
                    val reused = post("forgot-password", mapOf("type" to modes[1], "email" to address), 202)
                    assertEquals(first, reused)
                    assertEquals(before + 1, mail.deliveries.size)
                    post(
                        "reset-password",
                        mapOf(
                            "challengeId" to reused["challengeId"].asText(),
                            "code" to mail.deliveries.last().code,
                            "password" to "replacement-password-123",
                        ),
                        204,
                    )
                }
            }
        }

        @Test fun `staff own password change works without duty and revokes existing sessions and OTPs`() {
            val tokens = signIn(credentials().toMutableMap().also { it["type"] = "HOTEL" })
            clock.now = clock.now.plus(OtpChallengePolicy.RESEND_COOLDOWN)
            post("forgot-password", mapOf("email" to "staff@example.test", "type" to "HOTEL"), 202)

            fun change(currentPassword: String) =
                mvc
                    .perform(
                        put("/api/authentication/password")
                            .header("Authorization", "Bearer ${tokens["accessToken"].asText()}")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(
                                json.writeValueAsBytes(mapOf("currentPassword" to currentPassword, "newPassword" to "new-password-123")),
                            ),
                    ).andReturn()
                    .response
            assertEquals(401, change("wrong").status)
            assertEquals(204, change("correct-password-123").status)
            assertEquals(0, jdbc.queryForObject("select count(*) from staff_work_shifts", Int::class.java))
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from auth_challenges where subject_id='staff' and consumed_at is null and invalidated_at is null",
                    Int::class.java,
                ),
            )
            post("refresh", mapOf("token" to tokens["refreshToken"].asText()), 401)
            me(tokens["accessToken"].asText(), 401)
            signIn(credentials().toMutableMap().also { it["type"] = "HOTEL" }, 401)
            val updated = signIn(credentials(password = "new-password-123").toMutableMap().also { it["type"] = "HOTEL" })
            assertEquals("STAFF", me(updated["accessToken"].asText())["type"].asText())
        }

        @Test fun `hotel sign in and recovery resolve both identities through the existing security filters`() {
            for (type in listOf("OWNER", "STAFF")) {
                val input = credentials(type).toMutableMap().also { it["type"] = "HOTEL" }
                val tokens = signIn(input)
                assertEquals(type, me(tokens["accessToken"].asText())["type"].asText())
                clock.now = clock.now.plus(OtpChallengePolicy.RESEND_COOLDOWN)
                val reset = post("forgot-password", mapOf("type" to "HOTEL", "email" to input["email"]), 202)
                assertTrue(reset["challengeId"].asText().isNotBlank())
                assertEquals(input["email"], mail.deliveries.last().email)
                // The mail greets the account holder by the name the owning context keeps.
                assertEquals(mapOf("OWNER" to "Owner", "STAFF" to "Staff").getValue(type), mail.deliveries.last().name)
            }
            signIn(
                credentials("STAFF").toMutableMap().also {
                    it["type"] = "HOTEL"
                    it["password"] = "wrong"
                },
                401,
            )
            jdbc.update("update accommodation_staffs set is_active=false where id='staff'")
            signIn(credentials().toMutableMap().also { it["type"] = "HOTEL" }, 401)
            post(
                "otp/request",
                credentials().toMutableMap().also {
                    it["type"] = "HOTEL"
                    it["accommodationId"] = "hotel-a"
                },
                400,
            )
        }

        @Test fun `signin applies account activity scope and opaque codes through real security filter`() {
            val tokens = signIn()
            val identity = me(tokens["accessToken"].asText())
            assertEquals("staff", identity["id"].asText())
            assertEquals("receptionist", identity["roleCodes"][0].asText())
            // Every Staff reads their own name from the Staff profile, without staff.account.read.
            assertEquals("Staff", identity["name"].asText())
            // R6-web-12: the caller's own phone comes from the same record as the name.
            assertEquals("0909000222", identity["phone"].asText())
            assertFalse(identity.has("passwordHash"))
            assertEquals("hotel-a", me(signIn(credentials(scope = "hotel-b"))["accessToken"].asText())["accommodationId"].asText())
            signIn(credentials(password = "wrong"), 401)
            val owner = signIn(credentials("OWNER", null))
            val ownerIdentity = me(owner["accessToken"].asText())
            assertEquals("OWNER", ownerIdentity["type"].asText())
            assertEquals("Owner", ownerIdentity["name"].asText())
            assertEquals("0909000111", ownerIdentity["phone"].asText())
            jdbc.update("update accommodation_staffs set is_active=false where id='staff'")
            signIn(credentials(), 401)
            me(tokens["accessToken"].asText(), 401)
            post("refresh", mapOf("token" to tokens["refreshToken"].asText()), 401)
            assertEquals(
                401,
                mvc
                    .perform(get("/api/authentication/me"))
                    .andReturn()
                    .response.status,
            )
        }

        @Test fun `email verification consumes once and rejected codes persist attempts and lockout`() {
            val (id, code) = requestChallenge("verify")
            repeat(4) {
                post(
                    "email-verification/verify",
                    mapOf(
                        "challengeId" to id,
                        "code" to "000000".takeUnless { it == code }.orEmpty().padEnd(6, '1'),
                    ),
                    401,
                )
            }
            assertEquals(4, jdbc.queryForObject("select attempt_count from auth_challenges where id=?", Int::class.java, id))
            val token = post("email-verification/verify", mapOf("challengeId" to id, "code" to code))
            me(token["accessToken"].asText())
            post("email-verification/verify", mapOf("challengeId" to id, "code" to code), 401)
            clock.now = clock.now.plusSeconds(61)
            val (second, secondCode) = requestChallenge("verify")
            repeat(5) {
                post(
                    "email-verification/verify",
                    mapOf(
                        "challengeId" to second,
                        "code" to
                            if (secondCode ==
                                "999999"
                            ) {
                                "888888"
                            } else {
                                "999999"
                            },
                    ),
                    401,
                )
            }
            post("email-verification/verify", mapOf("challengeId" to second, "code" to secondCode), 401)
            assertNotNull(
                jdbc.queryForObject("select invalidated_at from auth_challenges where id=?", java.sql.Timestamp::class.java, second),
            )
        }

        @Test fun `reset replaces password invalidates challenges revokes sessions and prevents replay`() {
            val old = signIn()
            clock.now = clock.now.plus(OtpChallengePolicy.RESEND_COOLDOWN)
            val (verification, verificationCode) = requestChallenge("verify")
            val (reset, code) = requestChallenge("reset")
            post("reset-password", mapOf("challengeId" to reset, "code" to code, "password" to "short"), 400)
            post("email-verification/verify", mapOf("challengeId" to reset, "code" to code), 401)
            post("reset-password", mapOf("challengeId" to reset, "code" to code, "password" to "new-correct-password-123"), 204)
            me(old["accessToken"].asText(), 401)
            post("refresh", mapOf("token" to old["refreshToken"].asText()), 401)
            post("email-verification/verify", mapOf("challengeId" to verification, "code" to verificationCode), 401)
            post("reset-password", mapOf("challengeId" to reset, "code" to code, "password" to "another-password-123"), 401)
            signIn(credentials(), 401)
            signIn(credentials(password = "new-correct-password-123"))
        }

        @Test fun `challenge expiry and replacement are enforced using stored timestamps`() {
            val (old, oldCode) = requestChallenge("verify")
            clock.now = clock.now.plusSeconds(61)
            val (current, currentCode) = requestChallenge("verify")
            post("email-verification/verify", mapOf("challengeId" to old, "code" to oldCode), 401)
            clock.now = clock.now.plusSeconds(600)
            post("email-verification/verify", mapOf("challengeId" to current, "code" to currentCode), 401)
        }

        @Test fun `refresh rotates once and concurrent replay revokes the winning family durably`() {
            val old = signIn()
            val token = old["refreshToken"].asText()
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val futures =
                    (1..2).map {
                        pool.submit(
                            Callable {
                                start.await()
                                runCatching { refreshUseCase.execute(RefreshIdentityCommand(token)) }
                            },
                        )
                    }
                start.countDown()
                val results = futures.map { it.get(15, TimeUnit.SECONDS) }
                assertEquals(1, results.count { it.isSuccess })
                assertEquals(1, results.count { it.exceptionOrNull() is IdentityAuthenticationException })
                val winner = results.single { it.isSuccess }.getOrThrow()
                me(winner.accessToken, 401)
                post("refresh", mapOf("token" to winner.refreshToken), 401)
                assertEquals(0, jdbc.queryForObject("select count(*) from auth_refresh_sessions where revoked_at is null", Int::class.java))
            } finally {
                pool.shutdownNow()
            }
        }

        private fun guestToken(
            scope: String = "hotel-a",
            expiry: Instant = clock.now.plusSeconds(7200),
        ): String {
            val claims =
                JWTClaimsSet
                    .Builder()
                    .issuer("stayflow")
                    .audience("stayflow-api")
                    .subject("reservation")
                    .claim("subject_type", "GUEST")
                    .claim("accommodation_id", scope)
                    .issueTime(Date.from(clock.now))
                    .expirationTime(Date.from(expiry))
                    .build()
            return SignedJWT(JWSHeader(JWSAlgorithm.HS256), claims).also { it.sign(MACSigner(guestKey)) }.serialize()
        }

        private val guestOrigin = "https://guest.example.test"
        private val guestDevicePath = "/api/authentication/guest-device-session"
        private val guestDeviceCookieName =
            "__Host-stayflow-guest-" +
                MessageDigest
                    .getInstance("SHA-256")
                    .digest(guestOrigin.toByteArray(Charsets.UTF_8))
                    .joinToString("") { "%02x".format(it) }
                    .take(16)

        /** Never include cookie or bearer contents in assertions or failure messages. */
        private fun deviceResponse(
            request: AbstractMockHttpServletRequestBuilder<*>,
            expected: Int = 200,
        ): MockHttpServletResponse {
            val response = mvc.perform(request).andReturn().response
            assertEquals(expected, response.status, "Guest device HTTP status")
            return response
        }

        private fun deviceCookie(response: MockHttpServletResponse): Cookie {
            val value =
                response
                    .getHeaders("Set-Cookie")
                    .single { it.startsWith("$guestDeviceCookieName=") }
                    .substringBefore(';')
                    .substringAfter('=')
            assertTrue(value.isNotBlank(), "Guest device cookie is present")
            return Cookie(guestDeviceCookieName, value)
        }

        private fun adoptGuestDevice(
            bearer: String = guestToken(),
            previous: Cookie? = null,
        ): Pair<Cookie, MockHttpServletResponse> {
            val request =
                post(guestDevicePath)
                    .header("Authorization", "Bearer $bearer")
                    .header("X-StayFlow-Guest", "1")
                    .header("Origin", guestOrigin)
            if (previous != null) request.cookie(previous)
            val response = deviceResponse(request)
            return deviceCookie(response) to response
        }

        private fun restoreGuestDevice(
            cookie: Cookie,
            expected: Int = 200,
        ) = deviceResponse(get(guestDevicePath).cookie(cookie).header("X-StayFlow-Guest", "1"), expected)

        private fun assertGuestDeviceCleared(response: MockHttpServletResponse) {
            val cookies = response.getHeaders("Set-Cookie")
            assertEquals(1, cookies.size, "Only this PWA origin's guest cookie is cleared")
            assertTrue(cookies.single().startsWith("$guestDeviceCookieName="))
            assertTrue(cookies.single().contains("Max-Age=0"))
        }

        private fun assertGuestDeviceRetained(response: MockHttpServletResponse) {
            assertTrue(response.getHeaders("Set-Cookie").isEmpty(), "Only explicit device deletion clears the cookie")
        }

        private fun seedGuestBooking() {
            jdbc.update(
                """insert into guests(id,accommodation_id,code,source,created_at,updated_at)
                values ('device-booker','hotel-a','DEVICEGUEST','DIRECT',now(),now())""",
            )
            jdbc.update(
                """insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,
                check_in_at,check_out_at,checked_in_at,created_by_actor_type,created_by_actor_id,created_at,updated_at)
                values ('device-booking','hotel-a','DEVICEBOOKING','device-booker','DIRECT','CHECKED_IN',
                ?,?,?,'OWNER','owner',now(),now())""",
                java.sql.Timestamp.from(clock.now.minusSeconds(3600)),
                java.sql.Timestamp.from(clock.now.plusSeconds(7200)),
                java.sql.Timestamp.from(clock.now.minusSeconds(3600)),
            )
            // A stay's kind is fixed when it is created (T11): the room's stay is the booking's from the start.
            jdbc.update("delete from reservations where id='reservation'")
            jdbc.update(
                """insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code,booking_id,status,room_type_id,
                rate_plan,starts_at,checked_in_at,occupancy_applied_at)
                select 'BOOKING','reservation',id,?,accommodation_id,'TEST0001','device-booking','IN_HOUSE','type','DAY',?,?,?
                from rooms where id='room'""",
                java.sql.Timestamp.from(clock.now.plusSeconds(7200)),
                java.sql.Timestamp.from(clock.now.minusSeconds(3600)),
                java.sql.Timestamp.from(clock.now.minusSeconds(3600)),
                java.sql.Timestamp.from(clock.now.minusSeconds(3600)),
            )
        }

        private val pushPath = "/api/notification/guest-web-push"

        private fun registerPush(
            cookie: Cookie,
            suffix: String = "device",
        ) {
            deviceResponse(
                put("$pushPath/subscription")
                    .cookie(cookie)
                    .header("X-StayFlow-Guest", "1")
                    .header("X-StayFlow-Guest-Stay", "reservation")
                    .header("Origin", guestOrigin)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        json.writeValueAsBytes(
                            mapOf(
                                "endpoint" to "https://fcm.googleapis.com/fcm/send/$suffix",
                                "keys" to
                                    mapOf(
                                        "p256dh" to pushPublicKey,
                                        "auth" to Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(16) { 9 }),
                                    ),
                                "language" to "vi",
                            ),
                        ),
                    ),
                204,
            )
        }

        private fun pushCount(table: String): Int = jdbc.queryForObject("select count(*) from $table", Int::class.java)!!

        private fun seedPushMessage() {
            jdbc.update(
                """insert into requests(id,accommodation_id,room_id,reservation_id,category,content,status,origin,
                owner_staff_id,created_at,updated_at) values ('push-task','hotel-a','room','reservation','house-keeping',
                'Help','claimed','manual','staff',now(),now())""",
            )
            jdbc.update(
                """insert into communication_channels(id,accommodation_id,request_id,name,created_at,updated_at)
                values ('push-channel','hotel-a','push-task','Private',now(),now())""",
            )
            jdbc.update(
                """insert into communication_messages(id,accommodation_id,channel_id,sender_staff_id,body,client_message_id,created_at,updated_at)
                values ('push-message','hotel-a','push-channel','staff','Private message','push-client',now(),now())""",
            )
        }

        @Test fun `guest push HTTP config requires cookie and writes require trusted origin and intent`() {
            val cookie = adoptGuestDevice().first
            val config =
                json.readTree(
                    deviceResponse(
                        get("$pushPath/config").cookie(cookie).header("X-StayFlow-Guest", "1").header("X-StayFlow-Guest-Stay", "reservation"),
                    ).contentAsString,
                )
            assertTrue(config["enabled"].asBoolean())
            assertFalse(config["subscribed"].asBoolean())
            assertEquals(pushPublicKey, config["applicationServerKey"].asText())
            val anonymous = deviceResponse(get("$pushPath/config"), 401)
            assertFalse(anonymous.contentAsString.contains(pushPublicKey), "Anonymous response must not expose push configuration")
            val foreignStay =
                deviceResponse(
                    get("$pushPath/config").cookie(cookie).header("X-StayFlow-Guest", "1").header("X-StayFlow-Guest-Stay", "foreign-stay"),
                    403,
                )
            assertFalse(foreignStay.contentAsString.contains(pushPublicKey), "A stale tab must not read another stay's configuration")

            deviceResponse(
                get(
                    "$pushPath/config",
                ).header(
                    "Authorization",
                    "Bearer ${guestToken()}",
                ).header("X-StayFlow-Guest", "1")
                    .header("X-StayFlow-Guest-Stay", "reservation"),
                401,
            )
            deviceResponse(delete("$pushPath/subscription").cookie(cookie).header("Origin", guestOrigin), 401)
            deviceResponse(
                delete(
                    "$pushPath/subscription",
                ).cookie(
                    cookie,
                ).header("X-StayFlow-Guest", "1")
                    .header("X-StayFlow-Guest-Stay", "reservation")
                    .header("Origin", "https://evil.example"),
                403,
            )
            assertEquals(0, pushCount("notification_guest_web_push_devices"))
        }

        @Test fun `guest push registration is encrypted and logout or adoption invalidates subscription`() {
            val cookie = adoptGuestDevice().first
            registerPush(cookie)
            assertEquals(1, pushCount("notification_guest_web_push_devices"))
            val sealed = jdbc.queryForObject("select sealed_subscription from notification_guest_web_push_devices", String::class.java)!!
            assertFalse(sealed.contains("fcm.googleapis.com"))
            assertFalse(sealed.contains(pushPublicKey))
            val replacement = adoptGuestDevice(previous = cookie).first
            assertEquals(0, pushCount("notification_guest_web_push_devices"))
            registerPush(replacement)
            deviceResponse(
                delete(
                    guestDevicePath,
                ).cookie(
                    replacement,
                ).header("X-StayFlow-Guest", "1")
                    .header("X-StayFlow-Guest-Stay", "reservation")
                    .header("Origin", guestOrigin),
                204,
            )
            assertEquals(0, pushCount("notification_guest_web_push_devices"))
        }

        @Test fun `guest push target is device bound and visible acknowledgement cancels only that device`() {
            val first = adoptGuestDevice().first
            val second = adoptGuestDevice().first
            registerPush(first, "first")
            registerPush(second, "second")
            seedPushMessage()
            val enqueue = applicationPushEnqueue
            enqueue.execute("hotel-a", "reservation", "push-channel", "push-message")
            assertEquals(2, pushCount("notification_guest_web_push_deliveries"))
            val deliveries = jdbc.queryForList("select id from notification_guest_web_push_deliveries order by id", String::class.java)
            val responses =
                deliveries.map { id ->
                    mvc
                        .perform(
                            get(
                                "$pushPath/notifications/$id",
                            ).cookie(first).header("X-StayFlow-Guest", "1").header("X-StayFlow-Guest-Stay", "reservation"),
                        ).andReturn()
                        .response
                }
            assertEquals(listOf(200, 404), responses.map { it.status }.sorted())
            val target = json.readTree(responses.single { it.status == 200 }.contentAsString)
            assertEquals("push-task", target["taskId"].asText())
            assertFalse(target.has("body"))
            deviceResponse(
                post("$pushPath/acknowledgements")
                    .cookie(first)
                    .header("X-StayFlow-Guest", "1")
                    .header("X-StayFlow-Guest-Stay", "reservation")
                    .header("Origin", guestOrigin)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"messageIds\":[\"push-message\"]}"),
                204,
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from notification_guest_web_push_deliveries where status='ACKNOWLEDGED'",
                    Int::class.java,
                ),
            )
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from notification_guest_web_push_deliveries where status='PENDING'", Int::class.java),
            )
            jdbc.update("update requests set status='completed' where id='push-task'")
            val ownId = deliveries[responses.indexOfFirst { it.status == 200 }]
            deviceResponse(
                get(
                    "$pushPath/notifications/$ownId",
                ).cookie(first).header("X-StayFlow-Guest", "1").header("X-StayFlow-Guest-Stay", "reservation"),
            )
        }

        @Test fun `staff HTTP reply persists guest push once and message rollback leaves no delivery`() {
            val cookie = adoptGuestDevice().first
            registerPush(cookie)
            seedPushMessage()
            jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('staff','hotel-a','manager')")
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('staff','hotel-a','communication.message.send')",
            )
            val bearer = signIn()["accessToken"].asText()
            val staffConfig =
                deviceResponse(
                    get("$pushPath/config")
                        .header("Authorization", "Bearer $bearer")
                        .header("X-StayFlow-Guest", "1")
                        .header("X-StayFlow-Guest-Stay", "reservation"),
                    401,
                )
            assertFalse(
                staffConfig.contentAsString.contains(pushPublicKey),
                "Staff authentication must not expose guest push configuration",
            )

            fun sendReply(key: String) =
                deviceResponse(
                    post("/api/communication/accommodations/hotel-a/channels/push-channel/messages")
                        .header("Authorization", "Bearer $bearer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsBytes(mapOf("clientMessageId" to key, "body" to "A private reply"))),
                )
            val sent = json.readTree(sendReply("durable").contentAsString)["id"].asText()
            assertEquals(1, pushCount("notification_guest_web_push_deliveries"))
            assertEquals(sent, jdbc.queryForObject("select message_id from notification_guest_web_push_deliveries", String::class.java))
            sendReply("durable")
            assertEquals(1, pushCount("notification_guest_web_push_deliveries"))
            assertThrows(IllegalStateException::class.java) {
                work.execute {
                    sendReply("rolled-back")
                    error("Force caller transaction rollback")
                }
            }
            assertEquals(1, pushCount("notification_guest_web_push_deliveries"))
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from communication_messages where client_message_id='rolled-back'", Int::class.java),
            )
        }

        @Test fun `guest device persists only an opaque secure cookie and restores identity without bearer`() {
            val bearer = guestToken()
            val (cookie, adopted) = adoptGuestDevice(bearer)
            val attributes = adopted.getHeaders("Set-Cookie").single()
            assertTrue(attributes.startsWith("$guestDeviceCookieName="))
            assertTrue(attributes.contains("HttpOnly"))
            assertTrue(attributes.contains("Secure"))
            assertTrue(attributes.contains("SameSite=Lax"))
            assertTrue(attributes.contains("Path=/"))
            assertTrue(attributes.contains("Max-Age=${Duration.ofDays(400).seconds}"))
            assertFalse(attributes.contains("Domain=", ignoreCase = true))
            assertFalse(cookie.value == bearer, "Cookie must not contain the QR bearer")
            val stored = jdbc.queryForMap("select * from auth_guest_device_sessions")
            val storedHash = stored["token_hash"] as String
            assertTrue(digester.matchesDigest("guest-device:${cookie.value}", storedHash), "Only the device credential digest is stored")
            assertFalse(stored.values.any { it == cookie.value || it == bearer }, "No device or QR secret is persisted")
            assertEquals("reservation", stored["reservation_id"])
            assertEquals("hotel-a", stored["accommodation_id"])
            assertEquals(guestOrigin, stored["origin"])
            assertEquals(clock.now, (stored["token_issued_at"] as java.sql.Timestamp).toInstant())
            assertEquals(clock.now.plusSeconds(7200), (stored["token_expires_at"] as java.sql.Timestamp).toInstant())
            assertEquals(clock.now.plus(Duration.ofDays(400)), (stored["expires_at"] as java.sql.Timestamp).toInstant())
            val identity = json.readTree(adopted.contentAsString)
            assertEquals("GUEST", identity["type"].asText())
            for (field in listOf("accessToken", "refreshToken", "token", "cookie", "deviceToken")) assertFalse(identity.has(field))

            // A fresh HTTP request carries only the browser cookie, as after reopening the PWA.
            clock.now = clock.now.plusSeconds(3600)
            val restored = json.readTree(restoreGuestDevice(cookie).contentAsString)
            assertEquals(identity, restored)
            assertEquals("reservation", restored["id"].asText())
            assertEquals("hotel-a", restored["accommodationId"].asText())
            assertEquals("R", restored["roomCode"].asText())
            val currentIdentity =
                deviceResponse(
                    get("/api/authentication/me")
                        .cookie(cookie)
                        .header("X-StayFlow-Guest", "1")
                        .header("X-StayFlow-Guest-Stay", "reservation"),
                )
            assertTrue(currentIdentity.getHeader("Cache-Control")?.contains("no-store") == true, "Guest identity must not be cached")
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_refresh_sessions", Int::class.java))
        }

        @Test fun `guest device cookie requires explicit guest intent and never overrides staff bearer`() {
            val cookie = adoptGuestDevice().first
            deviceResponse(get("/api/authentication/me").cookie(cookie), 401)
            deviceResponse(get("/api/authentication/me").cookie(cookie).header("X-StayFlow-Guest", "0"), 401)
            val guest =
                deviceResponse(
                    get("/api/authentication/me")
                        .cookie(cookie)
                        .header("X-StayFlow-Guest", "1")
                        .header("X-StayFlow-Guest-Stay", "reservation"),
                )
            assertEquals("GUEST", json.readTree(guest.contentAsString)["type"].asText())
            val staffAccess = signIn()["accessToken"].asText()
            val staff =
                deviceResponse(
                    get("/api/authentication/me")
                        .cookie(cookie)
                        .header("X-StayFlow-Guest", "1")
                        .header("X-StayFlow-Guest-Stay", "another-stay")
                        .header("Authorization", "Bearer $staffAccess"),
                )
            assertEquals("STAFF", json.readTree(staff.contentAsString)["type"].asText())
            assertEquals("staff", json.readTree(staff.contentAsString)["id"].asText())
            // A stale Guest cookie must not impose cookie CSRF rules on the explicit Staff bearer.
            deviceResponse(
                post("/api/staff/accommodations/hotel-a/work-shifts/current/start")
                    .cookie(cookie)
                    .header("X-StayFlow-Guest", "1")
                    .header("X-StayFlow-Guest-Stay", "another-stay")
                    .header("Authorization", "Bearer $staffAccess")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsBytes(mapOf("durationHours" to 4))),
            )
            deviceResponse(
                post(guestDevicePath)
                    .cookie(cookie)
                    .header("X-StayFlow-Guest", "1")
                    .header("Origin", guestOrigin)
                    .header("Authorization", "Bearer $staffAccess"),
                401,
            )
            deviceResponse(
                get(guestDevicePath)
                    .cookie(cookie)
                    .header("X-StayFlow-Guest", "1")
                    .header("Authorization", "Bearer $staffAccess"),
                403,
            )
            deviceResponse(get(guestDevicePath).cookie(cookie), 403)
            assertGuestDeviceRetained(deviceResponse(get(guestDevicePath).header("X-StayFlow-Guest", "1"), 401))
            restoreGuestDevice(cookie)
        }

        @Test fun `guest cookie reads and mutations must name the expected stay even in the same hotel`() {
            val cookie = adoptGuestDevice().first
            jdbc.update(
                """insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code)
                select 'GUEST_QR','another-stay-in-hotel-a',id,?,accommodation_id,'TEST0002' from rooms where id='room'""",
                java.sql.Timestamp.from(clock.now.plusSeconds(7200)),
            )
            for (expectedStay in listOf(null, "another-stay-in-hotel-a")) {
                val read = get("/api/authentication/me").cookie(cookie).header("X-StayFlow-Guest", "1")
                val stream =
                    get("/api/communication/accommodations/hotel-a/channels/missing-channel/stream")
                        .cookie(cookie)
                        .header("X-StayFlow-Guest", "1")
                val media =
                    multipart("/api/task/accommodations/hotel-a/tasks/missing-task/attachments")
                        .file(MockMultipartFile("file", "synthetic.txt", "text/plain", "synthetic".toByteArray()))
                        .cookie(cookie)
                        .header("X-StayFlow-Guest", "1")
                        .header("Origin", guestOrigin)
                val mutation =
                    post("/api/inventory/accommodations/hotel-a/guest/orders/preview")
                        .cookie(cookie)
                        .header("X-StayFlow-Guest", "1")
                        .header("Origin", guestOrigin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[]}")
                for (request in listOf(read, stream, media, mutation)) {
                    if (expectedStay != null) request.header("X-StayFlow-Guest-Stay", expectedStay)
                    val denied = deviceResponse(request, 403)
                    assertEquals("PERMISSION_DENIED", json.readTree(denied.contentAsString)["code"].asText())
                    assertGuestDeviceRetained(denied)
                }
            }
            restoreGuestDevice(cookie)
            assertEquals(0, jdbc.queryForObject("select count(*) from service_orders", Int::class.java))
        }

        @Test fun `guest device adoption rejects missing intent untrusted origins and cross site metadata`() {
            val bearer = guestToken()
            val requests =
                listOf(
                    post(guestDevicePath).header("Origin", guestOrigin),
                    post(guestDevicePath).header("X-StayFlow-Guest", "1"),
                    post(guestDevicePath).header("X-StayFlow-Guest", "1").header("Origin", "https://foreign.example.test"),
                    post(guestDevicePath).header("X-StayFlow-Guest", "1").header("Origin", "null"),
                    post(guestDevicePath)
                        .header("X-StayFlow-Guest", "1")
                        .header("Origin", "$guestOrigin/path"),
                    post(guestDevicePath)
                        .header("X-StayFlow-Guest", "1")
                        .header("Origin", guestOrigin)
                        .header("Sec-Fetch-Site", "cross-site"),
                )
            for (request in requests) {
                val denied = deviceResponse(request.header("Authorization", "Bearer $bearer"), 403)
                assertEquals("PERMISSION_DENIED", json.readTree(denied.contentAsString)["code"].asText())
                assertTrue(denied.getHeaders("Set-Cookie").isEmpty(), "Rejected adoption issues no cookie")
            }
            deviceResponse(
                post(guestDevicePath)
                    .header("Authorization", "Bearer malformed")
                    .header("X-StayFlow-Guest", "1")
                    .header("Origin", guestOrigin),
                401,
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_guest_device_sessions", Int::class.java))
        }

        @Test fun `cookie authenticated writes reject CSRF for JSON multipart and device revocation`() {
            seedGuestBooking()
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel-a'")
            val cookie = adoptGuestDevice().first
            val previewPath = "/api/inventory/accommodations/hotel-a/guest/orders/preview"
            val deniedRequests =
                listOf(
                    post(previewPath).contentType(MediaType.APPLICATION_JSON).content("{\"items\":[]}"),
                    post(previewPath)
                        .header("Origin", "https://foreign.example.test")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[]}"),
                    post(previewPath)
                        .header("Origin", guestOrigin)
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[]}"),
                    multipart("/api/task/accommodations/hotel-a/tasks/missing-task/attachments")
                        .file(MockMultipartFile("file", "synthetic.txt", "text/plain", "synthetic".toByteArray())),
                    multipart("/api/task/accommodations/hotel-a/tasks/missing-task/attachments")
                        .file(MockMultipartFile("file", "synthetic.txt", "text/plain", "synthetic".toByteArray()))
                        .header("Origin", "https://foreign.example.test"),
                    delete(guestDevicePath).header("Origin", "https://foreign.example.test"),
                    delete(guestDevicePath).header("Origin", guestOrigin).header("Sec-Fetch-Site", "cross-site"),
                    delete(guestDevicePath),
                )
            for (request in deniedRequests) {
                val denied =
                    deviceResponse(
                        request.cookie(cookie).header("X-StayFlow-Guest", "1").header("X-StayFlow-Guest-Stay", "reservation"),
                        403,
                    )
                assertEquals("PERMISSION_DENIED", json.readTree(denied.contentAsString)["code"].asText())
                assertTrue(denied.getHeaders("Set-Cookie").isEmpty(), "Cross-site request cannot clear the cookie")
            }
            // The trusted request reaches input validation instead of the CSRF gate.
            deviceResponse(
                post(previewPath)
                    .cookie(cookie)
                    .header("X-StayFlow-Guest", "1")
                    .header("X-StayFlow-Guest-Stay", "reservation")
                    .header("Origin", guestOrigin)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"items\":[]}"),
                400,
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from service_orders", Int::class.java))
            restoreGuestDevice(cookie)
        }

        @Test fun `guest device rotation and revocation affect only the current device`() {
            val bearer = guestToken()
            val first = adoptGuestDevice(bearer).first
            val second = adoptGuestDevice(bearer).first
            assertFalse(first.value == second.value, "Devices receive independent opaque secrets")
            val rotated = adoptGuestDevice(bearer, first).first
            assertFalse(rotated.value == first.value, "Adoption rotates the current device secret")
            assertGuestDeviceRetained(restoreGuestDevice(first, 401))
            restoreGuestDevice(second)
            restoreGuestDevice(rotated)
            val revoked =
                deviceResponse(
                    delete(guestDevicePath)
                        .cookie(rotated)
                        .header("X-StayFlow-Guest", "1")
                        .header("Origin", guestOrigin),
                    204,
                )
            assertGuestDeviceCleared(revoked)
            assertGuestDeviceRetained(restoreGuestDevice(rotated, 401))
            restoreGuestDevice(second)
            me(bearer)
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from auth_guest_device_sessions where revoked_at is null", Int::class.java),
            )
        }

        @Test fun `guest device revocation clears missing malformed expired and ended cookies idempotently`() {
            val cookie = adoptGuestDevice().first
            jdbc.update("update reservations set expires_at=? where id='reservation'", java.sql.Timestamp.from(clock.now))
            for (candidate in listOf(null, Cookie(guestDeviceCookieName, "malformed"), cookie, cookie)) {
                val request = delete(guestDevicePath).header("X-StayFlow-Guest", "1").header("Origin", guestOrigin)
                if (candidate != null) request.cookie(candidate)
                assertGuestDeviceCleared(deviceResponse(request, 204))
            }
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from auth_guest_device_sessions where revoked_at is null", Int::class.java),
            )
        }

        @Test fun `guest device expiry and origin binding reject replay without changing browser cookies`() {
            val cookie = adoptGuestDevice().first
            val denied =
                deviceResponse(
                    get(guestDevicePath)
                        .cookie(cookie)
                        .header("X-StayFlow-Guest", "1")
                        .header("Origin", "https://foreign.example.test"),
                    403,
                )
            assertTrue(denied.getHeaders("Set-Cookie").isEmpty())
            restoreGuestDevice(cookie)
            jdbc.update("update auth_guest_device_sessions set origin='https://foreign.example.test'")
            assertGuestDeviceRetained(restoreGuestDevice(cookie, 401))
            jdbc.update("update auth_guest_device_sessions set origin=?", guestOrigin)
            clock.now = clock.now.plusSeconds(1)
            jdbc.update("update auth_guest_device_sessions set expires_at=?", java.sql.Timestamp.from(clock.now))
            assertGuestDeviceRetained(restoreGuestDevice(cookie, 401))
            assertGuestDeviceRetained(restoreGuestDevice(Cookie(guestDeviceCookieName, "malformed"), 401))
            assertGuestDeviceRetained(restoreGuestDevice(Cookie("__Host-stayflow-guest-foreign", cookie.value), 401))
        }

        @Test fun `guest device follows live room property and reservation state on every request`() {
            val cookie = adoptGuestDevice().first
            jdbc.update("update rooms set code='MOVED' where id='room'")
            assertEquals("MOVED", json.readTree(restoreGuestDevice(cookie).contentAsString)["roomCode"].asText())
            assertFalse(json.readTree(restoreGuestDevice(cookie).contentAsString)["nativePms"].asBoolean(true))
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel-a'")
            assertTrue(json.readTree(restoreGuestDevice(cookie).contentAsString)["nativePms"].asBoolean(false))
            jdbc.update("update rooms set is_active=false where id='room'")
            val rejectedApi =
                deviceResponse(
                    get("/api/authentication/me")
                        .cookie(cookie)
                        .header("X-StayFlow-Guest", "1")
                        .header("X-StayFlow-Guest-Stay", "reservation"),
                    401,
                )
            assertGuestDeviceRetained(rejectedApi)
            assertGuestDeviceRetained(restoreGuestDevice(cookie, 401))
            jdbc.update("update rooms set is_active=true where id='room'")
            restoreGuestDevice(cookie)
            jdbc.update("update accommodations set status='suspended' where id='hotel-a'")
            assertGuestDeviceRetained(restoreGuestDevice(cookie, 401))
            jdbc.update("update accommodations set status='active' where id='hotel-a'")
            restoreGuestDevice(cookie)
            jdbc.update("delete from reservations where id='reservation'")
            assertGuestDeviceRetained(restoreGuestDevice(cookie, 401))
        }

        @Test fun `guest device keeps overdue in house access until actual checkout`() {
            seedGuestBooking()
            val cookie = adoptGuestDevice().first
            clock.now = clock.now.plusSeconds(7201)
            restoreGuestDevice(cookie)
            val identity =
                deviceResponse(
                    get("/api/authentication/me")
                        .cookie(cookie)
                        .header("X-StayFlow-Guest", "1")
                        .header("X-StayFlow-Guest-Stay", "reservation"),
                )
            assertEquals("GUEST", json.readTree(identity.contentAsString)["type"].asText())
            jdbc.update(
                """update reservations set status='CHECKED_OUT',checked_out_at=?,checkout_finalized_at=?,expires_at=?
                where id='reservation'""",
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now),
            )
            val ended = restoreGuestDevice(cookie, 401)
            assertEquals("AUTHENTICATION_STAY_ENDED", json.readTree(ended.contentAsString)["code"].asText())
            assertGuestDeviceRetained(ended)
        }

        @Test fun `guest device original admission time prevents reuse after reversed and repeated check in`() {
            seedGuestBooking()
            val cookie = adoptGuestDevice().first
            clock.now = clock.now.plusSeconds(60)
            jdbc.update(
                "update reservations set status='PENDING',checked_in_at=null,expires_at=? where id='reservation'",
                java.sql.Timestamp.from(clock.now),
            )
            assertGuestDeviceRetained(restoreGuestDevice(cookie, 401))
            jdbc.update(
                "update reservations set status='IN_HOUSE',checked_in_at=?,expires_at=? where id='reservation'",
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now.plusSeconds(7200)),
            )
            assertGuestDeviceRetained(restoreGuestDevice(cookie, 401))
            val replacement = adoptGuestDevice().first
            restoreGuestDevice(replacement)
        }

        @Test fun `guest bearer has no refresh sessions exchange or fifteen minute limit and follows live reservation expiry`() {
            val access = guestToken()
            val guest = me(access)
            assertEquals("GUEST", guest["type"].asText())
            assertTrue(guest["name"].isNull)
            assertTrue(guest["phone"].isNull)
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_refresh_sessions", Int::class.java))
            assertEquals("AUTHENTICATION_FAILED", me(guestToken("hotel-b"), 401)["code"].asText())
            // R6-web-22: a verified Guest token of an ended stay says so; the guest app shows "stay ended", not "invalid QR".
            assertEquals("AUTHENTICATION_STAY_ENDED", me(guestToken(expiry = clock.now), 401)["code"].asText())
            clock.now = clock.now.plusSeconds(3600)
            assertEquals("reservation", me(access)["id"].asText())
            post("refresh", mapOf("token" to access), 401)
            jdbc.update("update reservations set expires_at=? where id='reservation'", java.sql.Timestamp.from(clock.now))
            assertEquals("AUTHENTICATION_STAY_ENDED", me(access, 401)["code"].asText())
            me(guestToken(), 401)
        }

        @Test fun `guest token cannot sign out a human session and removed sign in route cannot exchange it`() {
            val humanAccess = signIn()["accessToken"].asText()
            val guest = guestToken()
            assertEquals(
                401,
                mvc
                    .perform(
                        post("/api/authentication/sign-out")
                            .header("Authorization", "Bearer $guest"),
                    ).andReturn()
                    .response.status,
            )
            me(humanAccess)
            assertEquals(
                403,
                mvc
                    .perform(
                        post("/api/authentication/guest/sign-in")
                            .header("Authorization", "Bearer $guest")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsBytes(mapOf("token" to guest))),
                    ).andReturn()
                    .response.status,
            )
            assertEquals(1, jdbc.queryForObject("select count(*) from auth_refresh_sessions where revoked_at is null", Int::class.java))
        }

        @Test fun `removing reservation revokes previously issued guest bearer immediately`() {
            val access = guestToken()
            me(access)
            jdbc.update("delete from reservations where id='reservation'")
            me(access, 401)
        }

        @Test fun `forgot password response and cooldown do not expose account existence or transport failure`() {
            val known = mapOf("email" to "staff@example.test", "accommodationId" to "hotel-a")
            val unknown = mapOf("email" to "unknown@example.test", "accommodationId" to "hotel-a")
            val a = post("forgot-password", known, 202)
            val b = post("forgot-password", unknown, 202)
            assertEquals(a, post("forgot-password", known, 202))
            assertEquals(b, post("forgot-password", unknown, 202))
            assertEquals(1, mail.deliveries.size)
            assertEquals(1, jdbc.queryForObject("select count(*) from auth_challenges", Int::class.java))
            clock.now = clock.now.plusSeconds(60)
            mail.fail = true
            post("forgot-password", known, 202)
            post("forgot-password", unknown, 202)
            assertEquals(1, jdbc.queryForObject("select count(*) from auth_challenges", Int::class.java))
        }

        @Test fun `signout revokes access while expired access can refresh after inactivity`() {
            val token = signIn()
            val result =
                mvc
                    .perform(
                        post("/api/authentication/sign-out").header("Authorization", "Bearer ${token["accessToken"].asText()}"),
                    ).andReturn()
                    .response
            assertEquals(204, result.status)
            me(token["accessToken"].asText(), 401)
            val next = signIn()
            clock.now = clock.now.plusSeconds(900)
            me(next["accessToken"].asText(), 401)
            clock.now = clock.now.plus(Duration.ofDays(30))
            val refreshed = post("refresh", mapOf("token" to next["refreshToken"].asText()))
            me(refreshed["accessToken"].asText())
            assertEquals(
                403,
                mvc
                    .perform(
                        get("/unimplemented").header("Authorization", "Bearer ${signIn()["accessToken"].asText()}"),
                    ).andReturn()
                    .response.status,
            )
        }

        @Test fun `first class OTP routes share the single use email challenge lifecycle`() {
            val requested =
                post(
                    "otp/request",
                    mapOf(
                        "email" to "staff@example.test",
                        "password" to "correct-password-123",
                        "accommodationId" to "hotel-a",
                    ),
                )
            val code = mail.deliveries.single().code
            val challengeId = requested["challengeId"].asText()
            assertEquals(
                "EMAIL_VERIFICATION",
                jdbc.queryForObject("select purpose from auth_challenges where id=?", String::class.java, challengeId),
            )
            val verified = post("otp/verify", mapOf("challengeId" to challengeId, "code" to code))
            assertEquals("staff", me(verified["accessToken"].asText())["id"].asText())
            post("email-verification/verify", mapOf("challengeId" to challengeId, "code" to code), 401)
        }

        @Test fun `signing in on a second app right after a completed sign in gets a new code at once`() {
            // Console signs the Owner in, then the extension signs in the same account without waiting.
            val console = mapOf("type" to "OWNER", "email" to "owner@example.test", "password" to "correct-password-123")
            val first = post("otp/request", console)["challengeId"].asText()
            post("otp/verify", mapOf("challengeId" to first, "code" to mail.deliveries.last().code))
            val extension = console + ("type" to "HOTEL")
            clock.now = clock.now.plusSeconds(2)
            val second = post("otp/request", extension)["challengeId"].asText()
            assertNotEquals(first, second)
            assertEquals(2, mail.deliveries.size)
            val secondCode = mail.deliveries.last().code
            // The fresh code is still pending, so a repeated press keeps it instead of mailing another one.
            clock.now = clock.now.plusSeconds(1)
            assertEquals(second, post("otp/request", extension)["challengeId"].asText())
            assertEquals(2, mail.deliveries.size)
            val verified = post("otp/verify", mapOf("challengeId" to second, "code" to secondCode))
            assertEquals("OWNER", me(verified["accessToken"].asText())["type"].asText())
        }

        @Test fun `Owner Agency and Admin sign in through six digit email OTP without a work shift`() {
            val hash = secrets.passwordHash("correct-password-123")
            agencyAccount("agency", "agency@example.test")
            agencyMembership("agency")
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values ('admin','Admin','admin@example.test',?,'test-only',now(),now())",
                hash,
            )
            for ((type, email) in listOf(
                "OWNER" to "owner@example.test",
                "AGENCY" to "agency@example.test",
                "ADMIN" to "admin@example.test",
            )) {
                val input = mapOf("type" to type, "email" to email, "password" to "correct-password-123")
                post("otp/request", input + ("password" to "wrong-password-123"), 401)
                val challengeId = post("otp/request", input)["challengeId"].asText()
                val delivery = mail.deliveries.last()
                assertEquals(email to ChallengePurpose.EMAIL_VERIFICATION, delivery.email to delivery.purpose)
                assertTrue(delivery.code.matches(Regex("[0-9]{6}")), delivery.code)
                val shortCode = post("otp/verify", mapOf("challengeId" to challengeId, "code" to delivery.code.take(4)), 400)
                assertEquals("INVALID_INPUT", shortCode["code"].asText())
                assertEquals(0, jdbc.queryForObject("select attempt_count from auth_challenges where id=?", Int::class.java, challengeId))
                val verified = post("otp/verify", mapOf("challengeId" to challengeId, "code" to delivery.code))
                assertEquals("AUTHENTICATED", verified["status"].asText())
                assertFalse(verified.has("workShift"))
                assertEquals(type, me(verified["accessToken"].asText())["type"].asText())
            }
            assertEquals(3, jdbc.queryForObject("select count(*) from auth_refresh_sessions", Int::class.java))
            assertEquals(3, mail.deliveries.size)
            post("otp/request", credentials("OWNER", "hotel-a"), 400)
            post("otp/request", credentials("GUEST", "hotel-a"), 400)
        }

        @Test fun `password only sign in route is closed and issues no session`() {
            for (input in listOf(credentials("OWNER", null), credentials())) {
                val response =
                    mvc
                        .perform(
                            post("/api/authentication/sign-in")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json.writeValueAsBytes(input)),
                        ).andReturn()
                        .response
                assertEquals(401, response.status, response.contentAsString)
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_refresh_sessions", Int::class.java))
            assertTrue(mail.deliveries.isEmpty())
        }

        @Test fun `Admin action verification is bound to the requested action and consumed once`() {
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values ('admin','Admin','admin@example.test',?,'test-only',now(),now())",
                secrets.passwordHash("correct-password-123"),
            )
            val action = "property:hotel-a:suspend:active"
            val request =
                RequestActionVerificationCommand(
                    "ADMIN",
                    "admin",
                    null,
                    action,
                    scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
                )
            val first = requestAction.execute(request).challengeId
            val delivery = mail.deliveries.single()
            assertEquals("admin@example.test", delivery.email)
            assertEquals(ChallengePurpose.ACTION_VERIFICATION, delivery.purpose)
            val command =
                ConsumeActionVerificationCommand(
                    "ADMIN",
                    "admin",
                    null,
                    action,
                    first,
                    delivery.code,
                    scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
                )
            assertFalse(consumeAction.execute(command.copy(actionMaterial = "property:hotel-b:suspend:active")).accepted)
            assertFalse(consumeAction.execute(command).accepted)
            clock.now = clock.now.plusSeconds(61)
            val second = requestAction.execute(request).challengeId
            val valid = command.copy(challengeId = second, code = mail.deliveries.last().code)
            assertTrue(work.execute { consumeAction.execute(valid).accepted })
            assertFalse(consumeAction.execute(valid).accepted)
            // The used code no longer blocks the next action code within its cooldown.
            val third = requestAction.execute(request).challengeId
            assertNotEquals(second, third)
        }

        @Test fun `live accommodation and room availability reach domain policy through separate projections`() {
            val staffAccess = signIn()["accessToken"].asText()
            val guestAccess = guestToken()
            jdbc.update("update rooms set is_active=false where id='room'")
            assertEquals("AUTHENTICATION_FAILED", me(guestAccess, 401)["code"].asText())
            me(guestToken(), 401)
            me(staffAccess)
            jdbc.update("update rooms set is_active=true where id='room'")
            me(guestAccess)
            jdbc.update("update accommodations set deleted_at=now() where id='hotel-a'")
            me(staffAccess, 401)
            me(guestAccess, 401)
            signIn(credentials(), 401)
            me(guestToken(), 401)
        }

        private fun staffPasswordHash() =
            jdbc.queryForObject(
                "select i.password_hash from auth_login_identities i " +
                    "join auth_staff_credentials c on c.login_identity_id=i.id where c.staff_id='staff'",
                String::class.java,
            )

        @Test fun `an email address change invalidates a previously delivered reset code without changing credentials or sessions`() {
            val access = signIn()["accessToken"].asText()
            val (challengeId, code) = requestChallenge("reset")
            val oldHash = staffPasswordHash()
            work.execute {
                jdbc.execute("select lock_login_identity_emails(ARRAY['staff@example.test','new-address@example.test'])")
                jdbc.update("update accommodation_staffs set email='new-address@example.test' where id='staff'")
            }
            // The email change use case moves the login identity with the profile; mirror its result here.
            jdbc.update(
                "update auth_login_identities set email='new-address@example.test' " +
                    "where id=(select login_identity_id from auth_staff_credentials where staff_id='staff')",
            )
            post("reset-password", mapOf("challengeId" to challengeId, "code" to code, "password" to "replacement-password-123"), 401)
            assertEquals(oldHash, staffPasswordHash())
            assertEquals(1, jdbc.queryForObject("select count(*) from auth_refresh_sessions where revoked_at is null", Int::class.java))
            assertNull(
                jdbc.queryForObject("select consumed_at from auth_challenges where id=?", java.sql.Timestamp::class.java, challengeId),
            )
            assertNotNull(
                jdbc.queryForObject("select invalidated_at from auth_challenges where id=?", java.sql.Timestamp::class.java, challengeId),
            )
            assertEquals("new-address@example.test", me(access)["email"].asText())
        }

        @Test fun `reset by email alone sets one password for every role of the email and keeps Admin separate`() {
            val hash = secrets.passwordHash("correct-password-123")
            agencyAccount("reset-agency", "owner@example.test")
            agencyMembership("reset-agency")
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values ('reset-admin','Admin','owner@example.test',?,'test-only',now(),now())",
                hash,
            )
            val types = listOf("OWNER", "AGENCY", "ADMIN")
            val oldSessions =
                types.associateWith { type ->
                    signIn(mapOf("type" to type, "email" to "owner@example.test", "password" to "correct-password-123"))
                }
            // R6-web-12: Agency and Admin accounts keep no contact phone here.
            for (type in listOf("AGENCY", "ADMIN")) assertTrue(me(oldSessions.getValue(type)["accessToken"].asText())["phone"].isNull)

            // The person asks with the email alone; legacy type and hotel hints change nothing and add no second code.
            val request = mapOf("email" to "OWNER@example.test")
            val signInMails = mail.deliveries.size
            val person = post("forgot-password", request, 202)["challengeId"].asText()
            val code = mail.deliveries.last().code
            assertEquals(signInMails + 1, mail.deliveries.size)
            assertEquals(person, post("forgot-password", request, 202)["challengeId"].asText())
            for (type in listOf("OWNER", "AGENCY", "STAFF", "HOTEL")) {
                assertEquals(person, post("forgot-password", request + ("type" to type), 202)["challengeId"].asText())
            }
            assertEquals(
                person,
                post("forgot-password", request + mapOf("type" to "OWNER", "accommodationId" to "hotel-a"), 202)["challengeId"].asText(),
            )
            assertEquals(signInMails + 1, mail.deliveries.size)
            // Admin recovery is its own flow with its own code.
            val adminRequest = request + ("type" to "ADMIN")
            val adminReset = post("forgot-password", adminRequest, 202)["challengeId"].asText()
            val adminCode = mail.deliveries.last().code
            assertNotEquals(person, adminReset)
            assertEquals(signInMails + 2, mail.deliveries.size)

            post("reset-password", mapOf("challengeId" to person, "code" to code, "password" to "new-person-password-123"), 204)
            post("reset-password", mapOf("challengeId" to person, "code" to code, "password" to "another-password-123"), 401)
            for (type in listOf("OWNER", "AGENCY")) {
                signIn(mapOf("type" to type, "email" to "owner@example.test", "password" to "correct-password-123"), 401)
                signIn(mapOf("type" to type, "email" to "owner@example.test", "password" to "new-person-password-123"))
                post("refresh", mapOf("token" to oldSessions.getValue(type)["refreshToken"].asText()), 401)
            }
            // The Admin keeps its password and its session until its own reset.
            me(oldSessions.getValue("ADMIN")["accessToken"].asText())
            signIn(mapOf("type" to "ADMIN", "email" to "owner@example.test", "password" to "correct-password-123"))
            post("reset-password", mapOf("challengeId" to adminReset, "code" to adminCode, "password" to "admin-password-123"), 204)
            signIn(mapOf("type" to "ADMIN", "email" to "owner@example.test", "password" to "correct-password-123"), 401)
            signIn(mapOf("type" to "ADMIN", "email" to "owner@example.test", "password" to "admin-password-123"))
            signIn(mapOf("type" to "OWNER", "email" to "owner@example.test", "password" to "new-person-password-123"))

            val delivered = mail.deliveries.size
            for (type in listOf(null, "OWNER", "AGENCY", "STAFF", "HOTEL", "ADMIN")) {
                val unknown = mapOf("email" to "unknown@example.test")
                post("forgot-password", if (type == null) unknown else unknown + ("type" to type), 202)
            }
            post("forgot-password", adminRequest + ("accommodationId" to "hotel-a"), 400)
            assertEquals(delivered, mail.deliveries.size)
            post("forgot-password", mapOf("type" to "GUEST", "email" to "owner@example.test"), 400)
            post("forgot-password", mapOf("email" to "staff@example.test"), 202)
        }

        @Test fun `forgot password answers a known unavailable and unknown email with the same shape and sends only for usable accounts`() {
            val known = post("forgot-password", mapOf("email" to "staff@example.test"), 202)
            assertEquals(1, mail.deliveries.size)
            jdbc.update("update accommodation_staffs set is_active=false where id='staff'")
            clock.now = clock.now.plusSeconds(61)
            val inactive = post("forgot-password", mapOf("email" to "staff@example.test"), 202)
            val unknown = post("forgot-password", mapOf("email" to "nobody@example.test"), 202)
            assertEquals(1, mail.deliveries.size)
            assertEquals(known.fieldNames().asSequence().toSet(), inactive.fieldNames().asSequence().toSet())
            assertEquals(known.fieldNames().asSequence().toSet(), unknown.fieldNames().asSequence().toSet())
            // Cooldown: a repeated request inside the minute is answered the same way without another mail.
            clock.now = clock.now.plusSeconds(61)
            jdbc.update("update accommodation_staffs set is_active=true where id='staff'")
            val first = post("forgot-password", mapOf("email" to "staff@example.test"), 202)
            assertEquals(2, mail.deliveries.size)
            assertEquals(first, post("forgot-password", mapOf("email" to "staff@example.test"), 202))
            assertEquals(2, mail.deliveries.size)
        }

        @Test fun `mixed case stored emails support staff signin OTP and reset plus owner credentials`() {
            jdbc.update("update accommodation_staffs set email='  Staff@Example.Test  ' where id='staff'")
            jdbc.update("update accommodation_owner set email='Owner@Example.Test' where id='owner'")
            val input = credentials() + ("email" to "sTaFf@eXaMpLe.TeSt")
            assertEquals("staff", me(signIn(input)["accessToken"].asText())["id"].asText())
            val reset = post("forgot-password", mapOf("email" to "STAFF@EXAMPLE.TEST", "accommodationId" to "hotel-a"), 202)
            val resetCode = mail.deliveries.last().code
            post(
                "reset-password",
                mapOf(
                    "challengeId" to reset["challengeId"].asText(),
                    "code" to resetCode,
                    "password" to "replacement-password-123",
                ),
                204,
            )
            signIn(input, 401)
            assertEquals(
                "staff",
                me(signIn(input + ("password" to "replacement-password-123"))["accessToken"].asText())["id"].asText(),
            )
            val owner = signIn(credentials("OWNER", null) + ("email" to "oWnEr@EXAMPLE.TEST"))
            assertEquals("owner", me(owner["accessToken"].asText())["id"].asText())
            assertEquals(
                "  Staff@Example.Test  ",
                jdbc.queryForObject("select email from accommodation_staffs where id='staff'", String::class.java),
            )
        }

        @Test fun `staff email is globally unique including inactive accounts and login resolves its own scope`() {
            for (scope in listOf("hotel-a", "hotel-b")) {
                assertThrows(org.springframework.dao.DataIntegrityViolationException::class.java) {
                    jdbc.update(
                        """insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at)
                    values ('collision',?,' STAFF@EXAMPLE.TEST ','Staff',false,now(),now())""",
                        scope,
                    )
                }
            }
            jdbc.update(
                """insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at)
            values ('other-scope','hotel-b','other@example.test','Staff',true,now(),now())""",
            )
            jdbc.update(
                """insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
            values ('other-scope','hotel-b',?,now(),now())""",
                LoginIdentityFixture.forStaff(jdbc, "other-scope", secrets.passwordHash("other-password-123")),
            )
            val input = (credentials(password = "other-password-123") - "accommodationId") + ("email" to "OTHER@EXAMPLE.TEST")
            val isolated = signIn(input)
            assertEquals("other-scope", me(isolated["accessToken"].asText())["id"].asText())
            assertEquals("hotel-b", me(isolated["accessToken"].asText())["accommodationId"].asText())
            assertEquals("staff", me(signIn()["accessToken"].asText())["id"].asText())
        }

        @Test fun `owner namespace rejects canonical duplicates and preserves the original authenticated identity`() {
            val failure =
                assertThrows(org.springframework.dao.DataIntegrityViolationException::class.java) {
                    jdbc.update(
                        """insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at)
            values ('owner-collision','OWNER@EXAMPLE.TEST',?,'Owner',true,now(),now())""",
                        LoginIdentityFixture.forEmail(jdbc, "owner-collision@example.test", secrets.passwordHash("other-password-123")),
                    )
                }
            val sql = failure.mostSpecificCause as java.sql.SQLException
            assertEquals("23505", sql.sqlState)
            assertTrue(sql.message.orEmpty().contains("hotel_login_emails_pkey"))
            val duplicateIdentity =
                assertThrows(org.springframework.dao.DataIntegrityViolationException::class.java) {
                    jdbc.update(
                        "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) " +
                            "values ('duplicate-identity','owner@example.test','not-a-real-hash',now(),now())",
                    )
                }
            assertTrue(
                duplicateIdentity.mostSpecificCause.message
                    .orEmpty()
                    .contains("auth_login_identities_email_key"),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from accommodation_owner where lower(btrim(email))='owner@example.test'",
                    Int::class.java,
                ),
            )
            signIn(credentials("OWNER", null, "other-password-123") + ("email" to "OWNER@EXAMPLE.TEST"), 401)
            assertTrue(mail.deliveries.isEmpty())
            val typed = signIn(credentials("OWNER", null))
            assertEquals("owner", me(typed["accessToken"].asText())["id"].asText())
            val hotel = signIn(credentials("OWNER", null).toMutableMap().also { it["type"] = "HOTEL" })
            assertEquals("OWNER", me(hotel["accessToken"].asText())["type"].asText())
            assertEquals("owner", me(hotel["accessToken"].asText())["id"].asText())
        }

        @Test fun `a consumed OTP is replaced at once while a locked one returns retry timing`() {
            val input = credentials()
            val first = post("otp/request", input)
            assertEquals(first, post("otp/request", input))
            assertEquals(1, mail.deliveries.size)
            post("otp/verify", mapOf("challengeId" to first["challengeId"].asText(), "code" to mail.deliveries.single().code))
            clock.now = clock.now.plusMillis(1500)
            val second = post("otp/request", input)
            assertNotEquals(first, second)
            assertEquals(2, mail.deliveries.size)
            assertEquals(2, jdbc.queryForObject("select count(*) from auth_challenges", Int::class.java))
            val code = mail.deliveries.last().code
            repeat(5) {
                post(
                    "otp/verify",
                    mapOf(
                        "challengeId" to second["challengeId"].asText(),
                        "code" to
                            if (code ==
                                "999999"
                            ) {
                                "888888"
                            } else {
                                "999999"
                            },
                    ),
                    401,
                )
            }
            assertOtpCooldown(input, 60)
            assertEquals(2, mail.deliveries.size)
            clock.now = clock.now.plusSeconds(61)
            val third = post("otp/request", input)
            post("otp/verify", mapOf("challengeId" to third["challengeId"].asText(), "code" to mail.deliveries.last().code))
        }

        @Test fun `consumed reset OTP keeps a private accepted response until the next reset bucket`() {
            val input = mapOf("email" to "staff@example.test", "accommodationId" to "hotel-a")
            val first = post("forgot-password", input, 202)
            post(
                "reset-password",
                mapOf(
                    "challengeId" to first["challengeId"].asText(),
                    "code" to mail.deliveries.single().code,
                    "password" to "replacement-password-123",
                ),
                204,
            )
            for (email in listOf("staff@example.test", "unknown@example.test")) {
                val response =
                    mvc
                        .perform(
                            post("/api/authentication/forgot-password")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json.writeValueAsBytes(input + ("email" to email))),
                        ).andReturn()
                        .response
                assertEquals(202, response.status)
                assertNull(response.getHeader("Retry-After"))
                assertEquals(
                    setOf("challengeId"),
                    json
                        .readTree(response.contentAsString)
                        .fieldNames()
                        .asSequence()
                        .toSet(),
                )
                if (email == "staff@example.test") assertEquals(first, json.readTree(response.contentAsString))
            }
            assertEquals(1, mail.deliveries.size)
            assertEquals(1, jdbc.queryForObject("select count(*) from auth_challenges", Int::class.java))
            clock.now = clock.now.plusSeconds(60)
            val next = post("forgot-password", input, 202)
            assertNotEquals(first, next)
            assertEquals(2, mail.deliveries.size)
            post(
                "reset-password",
                mapOf(
                    "challengeId" to next["challengeId"].asText(),
                    "code" to mail.deliveries.last().code,
                    "password" to "another-password-123",
                ),
                204,
            )
        }

        private fun assertOtpCooldown(
            input: Any,
            seconds: Long,
        ) {
            val response =
                mvc
                    .perform(
                        post("/api/authentication/otp/request")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsBytes(input)),
                    ).andReturn()
                    .response
            assertEquals(429, response.status)
            assertEquals("OTP_COOLDOWN", json.readTree(response.contentAsString)["code"].asText())
            assertEquals(seconds.toString(), response.getHeader("Retry-After"))
        }

        @Test fun `existing access token reads grant revocation immediately without legacy columns`() {
            val token = signIn()["accessToken"].asText()
            assertEquals(listOf("property.room.read"), me(token)["permissionCodes"].map { it.asText() })
            jdbc.update("delete from authorization_staff_permissions where staff_id = 'staff'")
            jdbc.update("update accommodation_staffs set permission_codes = ARRAY['property.room.delete'] where id = 'staff'")
            assertTrue(me(token)["permissionCodes"].isEmpty)
        }

        @Test fun `suspending hotel blocks Staff and Guest identity while Owner remains available`() {
            val staff = signIn()["accessToken"].asText()
            val owner = signIn(credentials("OWNER", null))["accessToken"].asText()
            val guest = guestToken()
            jdbc.update("update accommodations set status = 'suspended' where id = 'hotel-a'")
            me(staff, 401)
            me(guest, 401)
            me(guestToken(), 401)
            me(owner)
            signIn(credentials(), 401)
            jdbc.update("update accommodations set status = 'active' where id = 'hotel-a'")
            me(staff)
        }

        @Test fun `action cooldown is isolated by hotel and operation while a used action gets a new code at once`() {
            val hotelA = ActionVerificationScope("property.accommodation.suspend", "hotel-a")
            val hotelB = hotelA.copy(targetId = "hotel-b")
            val manager = ActionVerificationScope("staff.create-manager", "hotel-a")

            fun request(scope: ActionVerificationScope) =
                requestAction.execute(RequestActionVerificationCommand("OWNER", "owner", null, "stable-binding", scope))

            fun command(
                scope: ActionVerificationScope,
                id: String,
            ) = ConsumeActionVerificationCommand("OWNER", "owner", null, "stable-binding", id, mail.deliveries.last().code, scope)
            val first = request(hotelA)
            assertTrue(work.execute { consumeAction.execute(command(hotelA, first.challengeId)).accepted })
            val second = request(hotelB)
            val secondCommand = command(hotelB, second.challengeId)
            assertEquals(second.challengeId, request(hotelB).challengeId)
            assertEquals(2, mail.deliveries.size)
            val third = request(manager)
            val thirdCommand = command(manager, third.challengeId)
            // The consumed hotel-a code needs no wait; its pending replacement is kept on a repeated press.
            clock.now = clock.now.plusSeconds(1)
            val fourth = request(hotelA)
            assertNotEquals(first.challengeId, fourth.challengeId)
            assertEquals(4, mail.deliveries.size)
            assertEquals(fourth.challengeId, request(hotelA).challengeId)
            assertEquals(4, mail.deliveries.size)
            assertTrue(work.execute { consumeAction.execute(secondCommand).accepted })
            assertTrue(work.execute { consumeAction.execute(thirdCommand).accepted })
            assertFalse(consumeAction.execute(secondCommand).accepted)
        }

        @Test fun `changed payload cannot bypass scope cooldown and replacement leaves other scopes valid`() {
            val hotelA = ActionVerificationScope("property.accommodation.suspend", "hotel-a")
            val hotelB = hotelA.copy(targetId = "hotel-b")

            fun request(
                scope: ActionVerificationScope,
                binding: String,
            ) = requestAction.execute(RequestActionVerificationCommand("OWNER", "owner", null, binding, scope))
            val first = request(hotelA, "revision-1")
            val firstCommand =
                ConsumeActionVerificationCommand(
                    "OWNER",
                    "owner",
                    null,
                    "revision-1",
                    first.challengeId,
                    mail.deliveries.last().code,
                    hotelA,
                )
            val second = request(hotelB, "revision-1")
            val secondCommand = firstCommand.copy(scope = hotelB, challengeId = second.challengeId, code = mail.deliveries.last().code)
            val cooldown = assertThrows(ActionVerificationException::class.java) { request(hotelA, "revision-2") }
            assertEquals("OTP_COOLDOWN", cooldown.code)
            assertEquals(2, mail.deliveries.size)
            // Wrong scope is rejected without consuming or spending the attempt budget of the real scope.
            assertFalse(consumeAction.execute(firstCommand.copy(scope = hotelB)).accepted)
            assertEquals(0, jdbc.queryForObject("select attempt_count from auth_challenges where id=?", Int::class.java, first.challengeId))
            clock.now = clock.now.plusSeconds(61)
            val replacement = request(hotelA, "revision-2")
            val newFirst =
                firstCommand.copy(
                    actionMaterial = "revision-2",
                    challengeId = replacement.challengeId,
                    code = mail.deliveries.last().code,
                )
            assertFalse(consumeAction.execute(firstCommand).accepted)
            assertTrue(work.execute { consumeAction.execute(secondCommand).accepted })
            assertTrue(work.execute { consumeAction.execute(newFirst).accepted })
        }

        @Test fun `concurrent same scope requests share one proof while distinct targets issue independently`() {
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(3)
            try {
                val requests =
                    listOf("hotel-a", "hotel-a", "hotel-b").map { target ->
                        pool.submit(
                            java.util.concurrent.Callable {
                                start.await()
                                requestAction
                                    .execute(
                                        RequestActionVerificationCommand(
                                            "OWNER",
                                            "owner",
                                            null,
                                            "payload",
                                            ActionVerificationScope("property.accommodation.suspend", target),
                                        ),
                                    ).challengeId
                            },
                        )
                    }
                start.countDown()
                val ids = requests.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }
                assertEquals(ids[0], ids[1])
                assertTrue(ids[0] != ids[2])
                assertEquals(
                    2,
                    jdbc.queryForObject("select count(*) from auth_challenges where purpose='ACTION_VERIFICATION'", Int::class.java),
                )
                assertEquals(2, mail.deliveries.size)
            } finally {
                pool.shutdownNow()
            }
        }

        @Test fun `Owner action OTP joins PostgreSQL business transaction and failed attempts commit`() {
            val action = "property:hotel-a:suspend:active"
            val id =
                requestAction
                    .execute(
                        RequestActionVerificationCommand(
                            "OWNER",
                            "owner",
                            null,
                            action,
                            scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
                        ),
                    ).challengeId
            val delivery = mail.deliveries.single()
            assertEquals("owner@example.test", delivery.email)
            assertEquals(ChallengePurpose.ACTION_VERIFICATION, delivery.purpose)
            val command =
                ConsumeActionVerificationCommand(
                    "OWNER",
                    "owner",
                    null,
                    action,
                    id,
                    delivery.code,
                    scope = ActionVerificationScope("property.accommodation.suspend", "hotel-a"),
                )
            assertFalse(work.execute { consumeAction.execute(command.copy(code = "bad-code")).accepted })
            assertEquals(1, jdbc.queryForObject("select attempt_count from auth_challenges where id = ?", Int::class.java, id))
            assertThrows(IllegalStateException::class.java) {
                work.execute {
                    assertTrue(consumeAction.execute(command).accepted)
                    jdbc.update("update accommodations set status = 'suspended' where id = 'hotel-a'")
                    error("Business failure")
                }
            }
            assertNull(jdbc.queryForObject("select consumed_at from auth_challenges where id = ?", java.sql.Timestamp::class.java, id))
            assertEquals("active", jdbc.queryForObject("select status from accommodations where id = 'hotel-a'", String::class.java))
            assertTrue(work.execute { consumeAction.execute(command).accepted })
            assertFalse(consumeAction.execute(command).accepted)
        }

        @Test fun `login is complete before duty and invalid duty choices do not affect login`() {
            val login = signIn()
            val access = login["accessToken"].asText()
            assertEquals("AUTHENTICATED", login["status"].asText())
            assertFalse(login.has("loginTicket"))
            assertEquals(listOf(4, 8, 12), shiftRequest("", access)["durationOptions"].map { it.asInt() })
            assertEquals("STAFF_SHIFT_DURATION_INVALID", shiftRequest("/start", access, mapOf("durationHours" to 6), 400)["code"].asText())
            assertEquals("STAFF_SHIFT_DURATION_REQUIRED", shiftRequest("/start", access, emptyMap<String, Any>(), 400)["code"].asText())
            assertEquals("STAFF_NO_SHIFT_TO_RESUME", shiftRequest("/start", access, mapOf("resume" to true), 409)["code"].asText())
            me(access)
            assertEquals(0, jdbc.queryForObject("select count(*) from staff_work_shifts", Int::class.java))
            val started = shiftRequest("/start", access, mapOf("durationHours" to 4))
            assertEquals(clock.now.plusSeconds(14400), Instant.parse(started["shift"]["expectedEndAt"].asText()))
            assertEquals(1, mail.deliveries.size)
        }

        @Test fun `both OTP aliases complete login without creating duty or login tickets`() {
            for ((index, endpoint) in listOf("otp/verify", "email-verification/verify").withIndex()) {
                clock.now = clock.now.plusSeconds(61)
                val (id, code) = requestChallenge("verify")
                val signed = post(endpoint, mapOf("challengeId" to id, "code" to code))
                assertEquals("AUTHENTICATED", signed["status"].asText())
                assertTrue(signed.path("refreshToken").isTextual)
                assertFalse(signed.has("loginTicket"))
                assertEquals(index + 1, jdbc.queryForObject("select count(*) from auth_refresh_sessions", Int::class.java))
                assertEquals(0, jdbc.queryForObject("select count(*) from staff_work_shifts", Int::class.java))
            }
        }

        @Test fun `resume preserves duty deadline while access and refresh remain valid after duty expiry`() {
            val first = signIn()
            val shift = shiftRequest("/start", first["accessToken"].asText(), mapOf("durationHours" to 4))["shift"]
            val end = Instant.parse(shift["expectedEndAt"].asText())
            clock.now = clock.now.plusSeconds(3600)
            val another = signIn()
            val access = another["accessToken"].asText()
            assertEquals(shift, shiftRequest("", access)["shift"])
            shiftRequest("/start", access, mapOf("durationHours" to 12), 409)
            shiftRequest("/start", access, mapOf("resume" to true, "durationHours" to 12), 409)
            assertEquals(shift, shiftRequest("/start", access, mapOf("resume" to true))["shift"])
            clock.now = end.minusSeconds(30)
            val refreshed = post("refresh", mapOf("token" to another["refreshToken"].asText()))
            assertEquals(clock.now.plusSeconds(900), Instant.parse(refreshed["expiresAt"].asText()))
            clock.now = end
            me(refreshed["accessToken"].asText())
            assertTrue(shiftRequest("", refreshed["accessToken"].asText())["shift"].isNull)
            post("refresh", mapOf("token" to refreshed["refreshToken"].asText()))
        }

        @Test fun `manager demotion updates permissions without logging out`() {
            jdbc.update("update authorization_staff_roles set role_code='manager' where staff_id='staff'")
            val manager = signIn()
            assertEquals("AUTHENTICATED", manager["status"].asText())
            assertFalse(manager.has("workShift"))
            jdbc.update("update authorization_staff_roles set role_code='receptionist' where staff_id='staff'")
            assertEquals("receptionist", me(manager["accessToken"].asText())["roleCodes"][0].asText())
            post("refresh", mapOf("token" to manager["refreshToken"].asText()))
            assertEquals(0, jdbc.queryForObject("select count(*) from staff_work_shifts", Int::class.java))
        }

        @Test fun `signout affects only the chosen login family and preserves other devices and duty`() {
            val first = signIn()
            val shift = shiftRequest("/start", first["accessToken"].asText(), mapOf("durationHours" to 4))["shift"]
            val second = signIn()
            assertEquals(
                204,
                mvc
                    .perform(
                        post("/api/authentication/sign-out")
                            .header("Authorization", "Bearer ${second["accessToken"].asText()}"),
                    ).andReturn()
                    .response.status,
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from staff_work_shifts where id=? and ended_at is null",
                    Int::class.java,
                    shift["id"].asText(),
                ),
            )
            me(first["accessToken"].asText())
            post("refresh", mapOf("token" to first["refreshToken"].asText()))
            me(second["accessToken"].asText(), 401)
            post("refresh", mapOf("token" to second["refreshToken"].asText()), 401)
        }

        @Test fun `concurrent duty start creates one shift without rotating the login session`() {
            val login = signIn()
            val gate = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val futures =
                    (1..2).map {
                        executor.submit<Int> {
                            gate.await()
                            mvc
                                .perform(
                                    post("/api/staff/accommodations/hotel-a/work-shifts/current/start")
                                        .header("Authorization", "Bearer ${login["accessToken"].asText()}")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(json.writeValueAsBytes(mapOf("durationHours" to 4))),
                                ).andReturn()
                                .response.status
                        }
                    }
                gate.countDown()
                assertEquals(listOf(200, 409), futures.map { it.get(15, TimeUnit.SECONDS) }.sorted())
                assertEquals(1, jdbc.queryForObject("select count(*) from staff_work_shifts", Int::class.java))
                assertEquals(1, jdbc.queryForObject("select count(*) from auth_refresh_sessions", Int::class.java))
                me(login["accessToken"].asText())
            } finally {
                executor.shutdownNow()
            }
        }
    }
