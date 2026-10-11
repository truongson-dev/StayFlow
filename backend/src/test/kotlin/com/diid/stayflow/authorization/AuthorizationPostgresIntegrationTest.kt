package com.diid.stayflow.authorization

import com.diid.stayflow.authentication.IdentityPostgresIntegrationTest
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authorization.domain.model.AccessChange
import com.diid.stayflow.authorization.domain.port.outbound.AccessChangeRepository
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.hibernate.resource.jdbc.spi.StatementInspector
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.hibernate.autoconfigure.HibernatePropertiesCustomizer
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import java.time.Instant
import java.util.Base64
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

@SpringBootTest
@AutoConfigureMockMvc
@Import(IdentityPostgresIntegrationTest.TestAdapters::class, AuthorizationPostgresIntegrationTest.AuditFailureAdapter::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class AuthorizationPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: IdentityPostgresIntegrationTest.TestClock,
        private val mail: IdentityPostgresIntegrationTest.TestEmail,
        private val audit: FailingAudit,
        private val snapshotBarrier: SnapshotReadBarrier,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
            }
        }

        class FailingAudit(
            private val delegate: AccessChangeRepository,
        ) : AccessChangeRepository {
            var fail = false

            override fun append(change: AccessChange) {
                check(!fail) { "Injected history persistence failure" }
                delegate.append(change)
            }

            override fun findPage(
                accommodationId: String,
                staffId: String?,
                before: Instant?,
                beforeId: String?,
                limit: Int,
            ) = delegate.findPage(accommodationId, staffId, before, beforeId, limit)
        }

        @TestConfiguration(proxyBeanMethods = false)
        class AuditFailureAdapter {
            @Bean @Primary
            fun failingAuthorizationAudit(
                @Qualifier("authorizationChanges") delegate: AccessChangeRepository,
            ) = FailingAudit(delegate)

            @Bean fun snapshotReadBarrier() = SnapshotReadBarrier()

            @Bean fun snapshotReadInspector(barrier: SnapshotReadBarrier) =
                HibernatePropertiesCustomizer { properties ->
                    properties["hibernate.session_factory.statement_inspector"] = barrier
                }
        }

        /** Pause an unlocked aggregate read at the statement that used to read memberships separately. */
        class SnapshotReadBarrier : StatementInspector {
            private val armed = AtomicBoolean(false)

            @Volatile private var readerThread = -1L
            var reached = CountDownLatch(1)
                private set
            var release = CountDownLatch(1)
                private set

            fun arm() {
                reached = CountDownLatch(1)
                release = CountDownLatch(1)
                readerThread = Thread.currentThread().id
                armed.set(true)
            }

            override fun inspect(sql: String): String {
                val query = sql.trimStart().lowercase()
                if (Thread.currentThread().id == readerThread && query.startsWith("select") &&
                    ("jsonb_build_object" in query || "authorization_staff_roles" in query) && armed.compareAndSet(true, false)
                ) {
                    reached.countDown()
                    check(release.await(15, TimeUnit.SECONDS)) { "Timed out waiting for snapshot writer" }
                }
                return sql
            }
        }

        private lateinit var ownerToken: String

        @BeforeEach fun seed() {
            audit.fail = false
            mail.deliveries.clear()
            mail.fail = false
            clock.now = Instant.parse("2026-09-06T12:00:00Z")
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_challenges, auth_refresh_sessions CASCADE")
            jdbc.update("UPDATE authorization_permissions SET is_active=true")
            val hash = passwords.passwordHash("correct-password-123")
            jdbc.update(
                "INSERT INTO accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) " +
                    "VALUES ('owner',?,?,'Owner',now(),now())",
                "owner@example.test",
                LoginIdentityFixture.forEmail(jdbc, "owner@example.test", hash),
            )
            jdbc.update(
                "INSERT INTO accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) " +
                    "VALUES ('other-owner',?,?,'Other',now(),now())",
                "other@example.test",
                LoginIdentityFixture.forEmail(jdbc, "other@example.test", hash),
            )
            for ((id, owner) in listOf("hotel" to "owner", "other-hotel" to "other-owner")) {
                jdbc.update(
                    "INSERT INTO accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "VALUES (?,?,?,?,'test-type','active','EXTERNAL',now(),now())",
                    id,
                    owner,
                    id,
                    id,
                )
            }
            for (id in listOf("target", "manager")) {
                jdbc.update(
                    "INSERT INTO accommodation_staffs(id,accommodation_id,email,name,created_at," +
                        "updated_at) VALUES (?,'hotel',?,?,now(),now())",
                    id,
                    "$id@example.test",
                    id,
                )
                jdbc.update(
                    "INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id," +
                        "created_at,updated_at) VALUES (?,'hotel',?,now(),now())",
                    id,
                    LoginIdentityFixture.forStaff(jdbc, id, hash),
                )
                jdbc.update(
                    "INSERT INTO authorization_staff_access(staff_id,accommodation_id,created_at," +
                        "updated_at) VALUES (?,'hotel',now(),now())",
                    id,
                )
            }
            jdbc.update("INSERT INTO authorization_staff_roles VALUES ('target','hotel','receptionist')")
            jdbc.update("INSERT INTO authorization_staff_permissions VALUES ('target','hotel','property.room.read')")
            jdbc.update("INSERT INTO authorization_staff_delegations VALUES ('target','hotel','property.room.read')")
            jdbc.update("INSERT INTO authorization_staff_roles VALUES ('manager','hotel','manager')")
            for (code in listOf(
                "authorization.staff_access.update",
                "authorization.staff_access.read",
                "authorization.permission.read",
                "authorization.change.read",
            )) {
                jdbc.update("INSERT INTO authorization_staff_permissions VALUES ('manager','hotel',?)", code)
            }
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            ownerToken = signIn("OWNER", "owner@example.test")
        }

        private fun signIn(
            type: String,
            email: String,
        ): String {
            val scope = if (type == "STAFF") "hotel" else null
            val credentials = mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to scope)
            val challenge = authentication("otp/request", credentials)["challengeId"].asText()
            val signed = authentication("otp/verify", mapOf("challengeId" to challenge, "code" to mail.deliveries.last().code))
            val accessToken = signed["accessToken"].asText()
            startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }

        private fun authentication(
            route: String,
            body: Any,
        ): JsonNode {
            val response =
                mvc
                    .perform(
                        post("/api/authentication/$route").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body)),
                    ).andReturn()
                    .response
            assertEquals(200, response.status, response.contentAsString)
            return json.readTree(response.contentAsString)
        }

        private fun read(
            path: String,
            token: String = ownerToken,
            expected: Int = 200,
        ): JsonNode {
            val response = mvc.perform(get(path).header("Authorization", "Bearer $token")).andReturn().response
            assertEquals(expected, response.status, response.contentAsString)
            return json.readTree(response.contentAsString)
        }

        private fun send(
            segment: String,
            body: Map<String, Any>,
            token: String = ownerToken,
            staff: String = "target",
            expected: Int = 200,
        ): JsonNode {
            val path = "/api/authorization/accommodations/hotel/staff/$staff/$segment"
            val request = if (segment == "roles" || segment == "delegations") put(path) else post(path)
            val response =
                mvc
                    .perform(
                        request
                            .header(
                                "Authorization",
                                "Bearer $token",
                            ).contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsBytes(body)),
                    ).andReturn()
                    .response
            assertEquals(expected, response.status, response.contentAsString)
            return json.readTree(response.contentAsString)
        }

        private fun permissionBody(
            codes: List<String>,
            revision: Long,
        ) = mapOf<String, Any>(
            "permissionCodes" to codes,
            "expectedRevision" to revision,
        )

        private fun grants() =
            jdbc
                .queryForList(
                    "SELECT permission_code FROM authorization_staff_permissions WHERE staff_id='target'",
                    String::class.java,
                ).toSet()

        private fun count(table: String) = jdbc.queryForObject("SELECT count(*) FROM $table", Int::class.java)!!

        @Test fun `revocation is direct across login sessions and retains revision audit`() {
            jdbc.update("INSERT INTO authorization_staff_permissions VALUES ('target','hotel','property.room.update')")
            val first = permissionBody(listOf("property.room.read"), 0)
            val deliveries = mail.deliveries.size
            send("permissions/revoke", first)
            assertEquals(deliveries, mail.deliveries.size)
            clock.now = clock.now.plusSeconds(61) // A new login retains the existing sign-in cooldown.
            val newLogin = signIn("OWNER", "owner@example.test")
            val afterLogin = mail.deliveries.size
            send("permissions/revoke", permissionBody(listOf("property.room.update"), 1), token = newLogin)
            assertTrue(grants().isEmpty())
            assertEquals(afterLogin, mail.deliveries.size)
            assertEquals(2, count("authorization_changes"))
        }

        @Test fun `production catalog templates and scoped me are exposed through authenticated endpoints`() {
            val permissions = read("/api/authorization/permissions")
            assertEquals(118, permissions.size())
            assertTrue(permissions.any { it["code"].asText() == "chatbot.chat.use" })
            assertTrue(permissions.any { it["code"].asText() == "audit.event.read" })
            assertEquals(5, read("/api/authorization/role-templates").size())
            val token = signIn("STAFF", "target@example.test")
            val mine = read("/api/authorization/accommodations/hotel/me", token)
            assertEquals("property.room.read", mine["permissionCodes"][0].asText())
            read("/api/authorization/permissions", token, 403)
            read("/api/authorization/accommodations/other-hotel/me", token, 404)
        }

        @Test fun `grant revoke and role application preserve unchanged memberships and match immutable audit snapshots`() {
            val grant = send("permissions/grant", permissionBody(listOf("property.room.update"), 0))
            assertEquals(1, grant["revision"].asInt())
            assertEquals(setOf("property.room.read", "property.room.update"), grants())
            assertEquals(
                1,
                jdbc.queryForObject(
                    "SELECT count(*) FROM authorization_staff_roles WHERE staff_id='target' AND role_code='receptionist'",
                    Int::class.java,
                ),
            )
            assertEquals(
                1,
                jdbc.queryForObject("SELECT count(*) FROM authorization_staff_delegations WHERE staff_id='target'", Int::class.java),
            )
            clock.now = clock.now.plusSeconds(1)
            send("permissions/revoke", permissionBody(listOf("property.room.update"), 1))
            assertEquals(setOf("property.room.read"), grants())
            val roles = mapOf<String, Any>("roleCodes" to listOf("receptionist"), "expectedRevision" to 2)
            clock.now = clock.now.plusSeconds(1)
            send("roles", roles)
            assertEquals(
                setOf(
                    "authorization.change.read",
                    "authorization.permission.read",
                    "authorization.staff_access.read",
                    "configuration.business_policy.read",
                    "configuration.system_flag.read",
                    "property.accommodation.read",
                    "staff.activity.read",
                    "property.pms_sync.onboard",
                    "property.pms_sync.realtime",
                    "property.floor.read",
                    "property.room_type.read",
                    "property.room_status.read",
                    "property.room.read",
                    "reservation.reservation.read",
                    "reservation.reservation.update",
                    "reservation.qr.generate",
                    "staff.account.read",
                    "task.task.read",
                    "task.task.create",
                    "task.task.claim",
                    "task.task.assign",
                    "task.task.complete",
                    "task.evidence.read",
                    "communication.channel.read",
                    "communication.message.send",
                    "communication.message.edit",
                    "communication.voice.use",
                    "guest.guest.read",
                    "guest.guest.create",
                    "guest.guest.update",
                    "guest.identity.read",
                    "guest.checkin_group.read",
                    "pricing.rate.read",
                    "pricing.season.read",
                    "pricing.voucher.read",
                    "booking.booking.read",
                    "booking.booking.create",
                    "booking.booking.update",
                    "booking.booking.cancel",
                    "booking.stay.check_in",
                    "booking.stay.check_out",
                    "booking.stay.reverse_check_in",
                    "billing.folio.read",
                    "billing.folio.adjust",
                    "billing.payment.create",
                    "billing.folio.transfer_receivable",
                    "finance.cash_shift.read",
                    "finance.cash_shift.open",
                    "finance.cash_shift.close",
                    "finance.cash_entry.read",
                    "finance.cash_entry.create",
                    "finance.debt.read",
                    "finance.business_day.read",
                    "inventory.item.read",
                    "inventory.service_order.read",
                    "inventory.service_order.create",
                    "inventory.service_order.update",
                    "einvoice.invoice.read",
                    "reporting.dashboard.read",
                    "reporting.report.read",
                ),
                grants(),
            )
            assertEquals(
                1,
                jdbc.queryForObject("SELECT count(*) FROM authorization_staff_delegations WHERE staff_id='target'", Int::class.java),
            )
            val history = read("/api/authorization/accommodations/hotel/changes?staffId=target")
            assertEquals(3, history["items"].size())
            assertEquals(grants(), history["items"][0]["afterState"]["permission_codes"].map { it.asText() }.toSet())
            assertThrows(Exception::class.java) { jdbc.update("UPDATE authorization_changes SET action='tampered'") }
            assertThrows(Exception::class.java) { jdbc.update("DELETE FROM authorization_changes") }
        }

        @Test fun `owner delegation enables only authorized ordinary delegate delta and never self change`() {
            jdbc.update("UPDATE authorization_staff_roles SET role_code='receptionist' WHERE staff_id='manager'")
            val manager = signIn("STAFF", "manager@example.test")
            send("permissions/grant", permissionBody(listOf("property.room.update"), 0), manager, expected = 403)
            // The scope covers what the target already holds; a delegate never edits a colleague with more access.
            val scope =
                mapOf<String, Any>(
                    "delegatablePermissionCodes" to listOf("property.room.read", "property.room.update"),
                    "expectedRevision" to 0,
                )
            send("delegations", scope, staff = "manager")
            send("permissions/grant", permissionBody(listOf("property.room.update"), 0), manager)
            send("permissions/grant", permissionBody(listOf("property.room.update"), 1), manager, "manager", 403)
            send(
                "delegations",
                mapOf("delegatablePermissionCodes" to emptyList<String>(), "expectedRevision" to 1),
                manager,
                expected = 403,
            )
        }

        @Test fun `delegated staff changes roles only within its delegatable scope and never demotes a manager`() {
            jdbc.update("UPDATE authorization_staff_roles SET role_code='receptionist' WHERE staff_id='manager'")
            // The delegate may hand out the receptionist and housekeeper templates, never the manager's.
            jdbc.update(
                "INSERT INTO authorization_staff_delegations SELECT DISTINCT 'manager','hotel',permission_code " +
                    "FROM authorization_role_template_permissions WHERE role_code IN ('receptionist','housekeeper')",
            )
            val manager = signIn("STAFF", "manager@example.test")

            fun roles(vararg codes: String) = mapOf<String, Any>("roleCodes" to codes.toList(), "expectedRevision" to 0)
            // A manager whose out-of-scope grants were trimmed: demoting it changes only in-scope permissions.
            jdbc.update("UPDATE authorization_staff_roles SET role_code='manager' WHERE staff_id='target'")
            val demote = send("roles", roles("receptionist"), manager, expected = 403)
            assertEquals("DELEGATION_SCOPE_EXCEEDED", demote["code"].asText())
            jdbc.update("UPDATE authorization_staff_roles SET role_code='receptionist' WHERE staff_id='target'")
            val promote = send("roles", roles("receptionist", "manager"), manager, expected = 403)
            assertEquals("DELEGATION_SCOPE_EXCEEDED", promote["code"].asText())
            assertEquals(0, count("authorization_changes"))

            val changed = send("roles", roles("receptionist", "housekeeper"), manager)
            assertEquals(setOf("receptionist", "housekeeper"), changed["roleCodes"].map { it.asText() }.toSet())
            assertEquals(1, count("authorization_changes"))
        }

        @Test fun `manager has owner tenant capabilities with OTP audit and immediate removal on existing token`() {
            val manager = signIn("STAFF", "manager@example.test")
            val mine = read("/api/authorization/accommodations/hotel/me", manager)
            val owner = read("/api/authorization/accommodations/hotel/me")
            assertEquals(owner["permissionCodes"].map { it.asText() }.toSet(), mine["permissionCodes"].map { it.asText() }.toSet())
            assertEquals("STAFF", mine["type"].asText())
            read("/api/property/accommodations/other-hotel", manager, 404)
            read("/api/authorization/accommodations/other-hotel/me", manager, 404)
            val hotels = read("/api/property/accommodations", manager)["items"]
            assertEquals(listOf("hotel"), hotels.map { it["id"].asText() })
            val delegations = mapOf<String, Any>("delegatablePermissionCodes" to listOf("property.room.update"), "expectedRevision" to 0)
            val changed = send("delegations", delegations, manager)
            assertEquals(1, changed["revision"].asInt())
            assertEquals("manager", read("/api/authorization/accommodations/hotel/changes")["items"][0]["actorId"].asText())
            val roles = mapOf<String, Any>("roleCodes" to listOf("receptionist"), "expectedRevision" to 0)
            send("roles", roles, staff = "manager")
            val demoted = read("/api/authorization/accommodations/hotel/me", manager)
            assertFalse("manager" in demoted["roleCodes"].map { it.asText() })
            assertFalse("authorization.delegation.update" in demoted["permissionCodes"].map { it.asText() })
            send("delegations", delegations + mapOf("expectedRevision" to 1), manager, expected = 403)
        }

        @Test fun `manager retains suspended tenant access and resumes it without OTP without impersonating owner`() {
            jdbc.update("UPDATE authorization_permissions SET is_active=false WHERE code='authorization.delegation.update'")
            val manager = signIn("STAFF", "manager@example.test")

            fun availability(action: String) {
                clock.now = clock.now.plusSeconds(120)
                val path = "/api/property/accommodations/hotel/$action"
                if (action == "resume") {
                    val response = mvc.perform(post(path).header("Authorization", "Bearer $manager")).andReturn().response
                    assertEquals(200, response.status, response.contentAsString)
                    return
                }
                val challengeResponse = mvc.perform(post("$path/challenge").header("Authorization", "Bearer $manager")).andReturn().response
                assertEquals(200, challengeResponse.status, challengeResponse.contentAsString)
                val challenge = json.readTree(challengeResponse.contentAsString)["challengeId"].asText()
                val response =
                    mvc
                        .perform(
                            post(path)
                                .header("Authorization", "Bearer $manager")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                    json.writeValueAsBytes(
                                        mapOf(
                                            "challengeId" to challenge,
                                            "code" to mail.deliveries.last().code,
                                        ),
                                    ),
                                ),
                        ).andReturn()
                        .response
                assertEquals(200, response.status, response.contentAsString)
            }
            availability("suspend")
            read("/api/property/accommodations/hotel", manager)
            read("/api/authorization/accommodations/hotel/me", manager)
            clock.now = clock.now.plusSeconds(120)
            val challenge =
                authentication(
                    "otp/request",
                    mapOf(
                        "type" to "STAFF",
                        "email" to "manager@example.test",
                        "password" to "correct-password-123",
                    ),
                )["challengeId"].asText()
            authentication("otp/verify", mapOf("challengeId" to challenge, "code" to mail.deliveries.last().code))
            availability("resume")
            assertEquals("active", jdbc.queryForObject("SELECT status FROM accommodations WHERE id='hotel'", String::class.java))
            jdbc.update("UPDATE accommodation_staffs SET is_active=false WHERE id='manager'")
            read("/api/authorization/accommodations/hotel/me", manager, 401)
        }

        @Test fun `direct grant rolls back revision and history on audit failure without sending OTP`() {
            val payload = permissionBody(listOf("property.room.update"), 0)
            val deliveries = mail.deliveries.size
            audit.fail = true
            assertEquals("INTERNAL_ERROR", send("permissions/grant", payload, expected = 500)["code"].asText())
            assertEquals(setOf("property.room.read"), grants())
            assertEquals(0, count("authorization_changes"))
            audit.fail = false
            send("permissions/grant", payload)
            assertEquals(setOf("property.room.read", "property.room.update"), grants())
            assertEquals(deliveries, mail.deliveries.size)
        }

        @Test fun `concurrent identical submissions produce one revision and one history record`() {
            val body = permissionBody(listOf("property.room.update"), 0)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val tasks =
                    (1..2).map {
                        Callable {
                            mvc
                                .perform(
                                    post(
                                        "/api/authorization/accommodations/hotel/staff/target/permissions/grant",
                                    ).header(
                                        "Authorization",
                                        "Bearer $ownerToken",
                                    ).contentType(MediaType.APPLICATION_JSON)
                                        .content(json.writeValueAsBytes(body)),
                                ).andReturn()
                                .response.status
                        }
                    }
                val statuses = executor.invokeAll(tasks).map { it.get(20, TimeUnit.SECONDS) }.sorted()
                assertEquals(listOf(200, 409), statuses)
                assertEquals(1, count("authorization_changes"))
                assertEquals(
                    1,
                    jdbc.queryForObject("SELECT revision FROM authorization_staff_access WHERE staff_id='target'", Int::class.java),
                )
            } finally {
                executor.shutdownNow()
            }
        }

        @Test fun `history cursor has no duplicate records and stays within the authorized property`() {
            send("permissions/grant", permissionBody(listOf("property.room.update"), 0))
            clock.now = clock.now.plusSeconds(1)
            send("permissions/revoke", permissionBody(listOf("property.room.update"), 1))
            val first = read("/api/authorization/accommodations/hotel/changes?size=1")
            val second = read("/api/authorization/accommodations/hotel/changes?size=1&cursor=" + first["nextCursor"].asText())
            assertNotEquals(first["items"][0]["id"], second["items"][0]["id"])
            assertTrue(second["nextCursor"].isNull)
            read("/api/authorization/accommodations/other-hotel/changes", expected = 404)
            read("/api/authorization/accommodations/hotel/changes?size=101", expected = 400)
        }

        @Test fun `history shows a change a release migration made`() {
            jdbc.update(
                "INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action," +
                    "before_state,after_state,revision,occurred_at) VALUES ('migrated','hotel','target','SYSTEM'," +
                    "'migration:V0_1_17','GRANT_PERMISSIONS',?::jsonb,?::jsonb,1,now())",
                """{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}""",
                """{"role_codes":[],"permission_codes":["property.room.read"],"delegatable_permission_codes":[]}""",
            )
            val change = read("/api/authorization/accommodations/hotel/changes?staffId=target")["items"][0]
            assertEquals("SYSTEM", change["actorType"].asText())
            assertEquals("migration:V0_1_17", change["actorId"].asText())
            assertEquals("GRANT_PERMISSIONS", change["action"].asText())
        }

        @Test fun `permission revocation or catalog inactivation takes effect with an existing access token`() {
            val token = signIn("STAFF", "target@example.test")
            assertEquals(1, read("/api/authentication/me", token)["permissionCodes"].size())
            jdbc.update("UPDATE authorization_permissions SET is_active=false WHERE code='property.room.read'")
            assertEquals(0, read("/api/authentication/me", token)["permissionCodes"].size())
            jdbc.update("UPDATE authorization_permissions SET is_active=true WHERE code='property.room.read'")
            send("permissions/revoke", permissionBody(listOf("property.room.read"), 0))
            assertEquals(0, read("/api/authentication/me", token)["permissionCodes"].size())
        }

        @Test fun `unlocked current access never mixes revision and memberships across a concurrent commit`() {
            val before = read("/api/authorization/accommodations/hotel/staff/target")
            val body = mapOf("roleCodes" to listOf("manager"), "expectedRevision" to 0)
            val pool = Executors.newSingleThreadExecutor()
            val readerReady = CountDownLatch(1)
            try {
                val observed =
                    pool.submit<JsonNode> {
                        snapshotBarrier.arm()
                        readerReady.countDown()
                        read("/api/authorization/accommodations/hotel/staff/target")
                    }
                assertTrue(readerReady.await(10, TimeUnit.SECONDS))
                assertTrue(snapshotBarrier.reached.await(10, TimeUnit.SECONDS), "Reader did not reach aggregate statement")
                val after = send("roles", body)
                snapshotBarrier.release.countDown()
                val result = observed.get(15, TimeUnit.SECONDS)

                fun state(value: JsonNode) =
                    listOf(
                        value["revision"].asLong(),
                        value["roleCodes"].map { it.asText() }.toSet(),
                        value["permissionCodes"].map { it.asText() }.toSet(),
                        value["delegatablePermissionCodes"].map { it.asText() }.toSet(),
                    )
                assertTrue(state(result) == state(before) || state(result) == state(after), "Torn aggregate snapshot: $result")
                assertEquals(1, count("authorization_changes"))
            } finally {
                snapshotBarrier.release.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `Owner permission and template catalog reads fail closed when capability is inactive`() {
            jdbc.update("UPDATE authorization_permissions SET is_active=false WHERE code='authorization.permission.read'")
            try {
                read("/api/authorization/permissions", expected = 403)
                read("/api/authorization/role-templates", expected = 403)
            } finally {
                jdbc.update("UPDATE authorization_permissions SET is_active=true WHERE code='authorization.permission.read'")
            }
            read("/api/authorization/permissions")
            read("/api/authorization/role-templates")
        }

        @Test fun `foreign scope membership is rejected by PostgreSQL composite key`() {
            assertThrows(Exception::class.java) {
                jdbc.update("INSERT INTO authorization_staff_permissions VALUES ('target','other-hotel','property.room.update')")
            }
        }
    }
