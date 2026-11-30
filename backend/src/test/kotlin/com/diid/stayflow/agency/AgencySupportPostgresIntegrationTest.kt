package com.diid.stayflow.agency

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import java.util.Base64

@SpringBootTest(properties = ["staff.work-shift.expiry-enabled=false"])
@Import(CapturedVerificationEmail.Adapters::class)
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
@org.junit.jupiter.api.TestInstance(org.junit.jupiter.api.TestInstance.Lifecycle.PER_CLASS)
@org.springframework.test.annotation.DirtiesContext(classMode = org.springframework.test.annotation.DirtiesContext.ClassMode.AFTER_CLASS)
class AgencySupportPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val chatStreams: com.diid.stayflow.communication.application.port.inbound.SubscribeAgencyConversationUseCase,
        private val chatSubscribers: com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSubscribers,
        private val guestTokens: com.diid.stayflow.booking.application.port.outbound.GuestAccessTokens,
        private val reminders: com.diid.stayflow.subscription.application.port.inbound.RemindExpiringSubscriptionsUseCase,
    ) {
        @org.springframework.test.context.bean.override.mockito.MockitoSpyBean
        private lateinit var loginIdentities: com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository

        @Autowired
        private lateinit var transactionManager: org.springframework.transaction.PlatformTransactionManager

        @Autowired
        private lateinit var createOwner: com.diid.stayflow.authentication.application.port.inbound.CreateOwnerAccountUseCase

        companion object {
            private val schema =
                "agency_workspace_" +
                    java.util.UUID
                        .randomUUID()
                        .toString()
                        .replace("-", "")
            private val supportMediaRoot =
                java.nio.file.Files
                    .createTempDirectory("support-integration-")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("support.media.root") { supportMediaRoot.toString() }
                registry.add("communication.media.root") { supportMediaRoot.resolve("conversation").toString() }
                registry.add("spring.datasource.url") {
                    val url = System.getenv("AUTH_TEST_DATABASE_URL")
                    url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema"
                }
                registry.add("spring.flyway.schemas") { schema }
                registry.add("spring.flyway.default-schema") { schema }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
            }
        }

        @org.junit.jupiter.api.AfterAll fun cleanMediaFixture() {
            jdbc.execute("drop schema if exists $schema cascade")
            java.nio.file.Files.walk(supportMediaRoot).use { paths ->
                paths.sorted(java.util.Comparator.reverseOrder()).forEach {
                    java.nio.file.Files
                        .deleteIfExists(it)
                }
            }
        }

        private val password = "correct-password-123"
        private lateinit var admin: String
        private lateinit var agency: String
        private lateinit var otherAgency: String
        private lateinit var agencyId: String
        private lateinit var agencyAccountId: String
        private lateinit var otherAgencyAccountId: String
        private lateinit var otherAgencyId: String
        private lateinit var owner: String
        private lateinit var hotel: String

        private fun call(
            request: AbstractMockHttpServletRequestBuilder<*>,
            token: String? = null,
            body: Any? = null,
            status: Int = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))
            val response = mvc.perform(request).andReturn().response
            assertEquals(status, response.status, response.contentAsString)
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun signIn(
            type: String,
            email: String,
            password: String = this.password,
        ) = verifiedSignIn(type, email, password, null)["accessToken"].asText()

        private fun verifiedSignIn(
            type: String,
            email: String,
            password: String,
            scope: String?,
        ): JsonNode {
            val credentials = mapOf("type" to type, "email" to email, "password" to password, "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), body = credentials)["challengeId"].asText()
            return call(post("/api/authentication/otp/verify"), body = mapOf("challengeId" to challenge, "code" to mail.code(email)))
        }

        private fun customer(
            code: String,
            email: String,
            typedPassword: String = password,
        ) = mapOf(
            "accommodation" to mapOf("name" to code, "code" to code, "type" to "hotel"),
            "customer" to mapOf("name" to "Owner", "email" to email, "password" to typedPassword),
        )

        private lateinit var referenceCatalog: Map<String, List<Map<String, Any?>>>

        @org.junit.jupiter.api.BeforeAll fun captureReferenceCatalog() {
            referenceCatalog =
                listOf(
                    "subscription_plan_versions",
                    "subscription_plan_prices",
                    "subscription_plan_entitlements",
                    "subscription_plan_components",
                ).associateWith { table ->
                    val referenceCodes =
                        "('STARTER','PRO','BUSINESS','ENTERPRISE','TRIAL','BASE','GUEST_OPERATIONS','AI_ASSISTANT','PMS_SYNC'," +
                            "'SERVICES_STOCK','FINANCE_INVOICING','OPERATIONS_INSIGHTS','CAPACITY_PROPERTY','CAPACITY_ROOMS','CAPACITY_STAFF')"
                    jdbc.queryForList(
                        if (table == "subscription_plan_versions") {
                            "select * from $table where plan_code in $referenceCodes"
                        } else {
                            "select * from $table where plan_version_id in " +
                                "(select id from subscription_plan_versions where plan_code in $referenceCodes)"
                        },
                    )
                }
        }

        @BeforeEach fun seed() {
            jdbc.update("delete from admin_permission_template_permissions where template_code='CUSTOM_SUPPORT'")
            jdbc.update("delete from admin_permission_templates where code='CUSTOM_SUPPORT'")
            jdbc.execute(
                "TRUNCATE admins, agency_organizations, agency_accounts, accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges, subscription_payment_qrs CASCADE",
            )
            // TRUNCATE CASCADE follows the plan author FK even when reference rows have no author.
            // Restore exact migrated reference data instead of duplicating the pricing/entitlement seed.
            referenceCatalog.forEach { (table, rows) ->
                rows.forEach { row ->
                    jdbc.update(
                        "insert into $table (${row.keys.joinToString(",")}) values (${row.keys.joinToString(",") { "?" }})",
                        *row.values.toTypedArray(),
                    )
                }
            }
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values ('admin','Admin','admin@example.test',?,'test-only',now(),now())",
                passwords.passwordHash(password),
            )
            admin = signIn("ADMIN", "admin@example.test")
            agencyId =
                call(
                    post("/api/agency/organizations"),
                    admin,
                    mapOf("name" to "Agency", "email" to "agency@example.test", "password" to password),
                    201,
                )["id"].asText()
            otherAgencyId =
                call(
                    post("/api/agency/organizations"),
                    admin,
                    mapOf("name" to "Other", "email" to "other@example.test", "password" to password),
                    201,
                )["id"].asText()
            agency = signIn("AGENCY", "agency@example.test")
            otherAgency = signIn("AGENCY", "other@example.test")
            agencyAccountId = call(get("/api/authentication/me"), agency)["id"].asText()
            otherAgencyAccountId = call(get("/api/authentication/me"), otherAgency)["id"].asText()
            assertTrue(agencyId != agencyAccountId)
            assertTrue(otherAgencyId != otherAgencyAccountId)
            val created = call(post("/api/property/accommodations"), agency, customer("HOTEL", "owner@example.test"), 201)
            hotel = created["id"].asText()
            assertEquals(agencyId, created["agencyId"].asText())
            owner = signIn("OWNER", "owner@example.test")
            // Most of this suite starts from a hotel no subscription covers; the trial a new Owner gets has its own tests.
            dropTrial()
        }

        private fun dropTrial() {
            val trials = "select id from owner_subscriptions where plan_code='TRIAL'"
            jdbc.update("delete from owner_trials")
            jdbc.update("delete from subscription_properties where subscription_id in ($trials)")
            jdbc.update("delete from subscription_assignment_history where subscription_id in ($trials)")
            jdbc.update("delete from owner_subscriptions where plan_code='TRIAL'")
        }

        @Test fun `unassigned property blocks operations until Admin assigns a plan while Owner retains onboarding and support`() {
            for (createdAt in listOf("2020-01-01T00:00:00Z", "2026-10-26T00:00:00Z")) {
                jdbc.update("update accommodations set created_at=?::timestamptz where id=?", createdAt, hotel)
                assertTrue(call(get("/api/authorization/accommodations/$hotel/me"), owner)["permissionCodes"].isEmpty)
                for (path in listOf("/api/property/accommodations/$hotel/rooms", "/api/staff/accommodations/$hotel/staff")) {
                    assertEquals("SUBSCRIPTION_REQUIRED", call(get(path), owner, status = 403)["code"].asText())
                }
                call(post("/api/property/accommodations/$hotel/floors"), owner, mapOf("code" to "BLOCKED", "name" to "Blocked"), 403)
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from floors where accommodation_id=?", Int::class.java, hotel))
            assertTrue(call(get("/api/subscriptions/plans"), owner).size() > 0)
            assertTrue(call(get("/api/subscriptions/assignments"), owner).isEmpty)
            call(get("/api/subscriptions/accommodations/$hotel/payment-qr"), owner)
            call(
                post("/api/support/accommodations/$hotel/tickets"),
                owner,
                mapOf("category" to "USAGE", "content" to "Please assign a plan"),
                201,
            )
            capacityPlan(rooms = 20, staff = 10)
            for (actor in listOf(owner, agency)) {
                call(
                    put("/api/subscriptions/assignments"),
                    actor,
                    mapOf("months" to 1, "planCode" to "CAPACITY_TEST", "accommodationIds" to listOf(hotel)),
                    403,
                )
            }
            cover(hotel)
            call(get("/api/property/accommodations/$hotel/rooms"), owner)
            call(post("/api/property/accommodations/$hotel/rooms"), owner, roomInput(hotel, "101"), 201)
        }

        @Test fun `removing coverage blocks existing guest sessions across operations and reassignment restores access`() {
            val second = secondProperty()
            capacityPlan(rooms = 20, staff = 10)
            val assigned = cover(hotel, second)
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id=?", hotel)
            val employee = staff("subscription-staff", hotel, onDuty = true)
            val shiftPath = "/api/staff/accommodations/$hotel/work-shifts/current"
            val shiftEnd = call(get(shiftPath), employee)["shift"]["expectedEndAt"].asText()
            val room = call(post("/api/property/accommodations/$hotel/rooms"), owner, roomInput(hotel, "101"), 201)["id"].asText()
            val now = java.time.Instant.now()
            val stay = "subscription-guest-stay"
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "subscription-guest", hotel, "SUB-GUEST", "Subscription Guest")
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,checked_in_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "select 'subscription-booking',id,'SUB-BOOKING','subscription-guest','DIRECT','CHECKED_IN',?,?,?," +
                    "'OWNER',owner_id,now(),now() from accommodations where id=?",
                java.sql.Timestamp.from(now.minusSeconds(60)),
                java.sql.Timestamp.from(now.plusSeconds(86400)),
                java.sql.Timestamp.from(now.minusSeconds(60)),
                hotel,
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,accommodation_id,booking_id,room_type_id,rate_plan,base_amount,room_total," +
                    "status,code,starts_at,expires_at,checked_in_at,created_at,updated_at) " +
                    "select 'BOOKING',?,id,accommodation_id,'subscription-booking',room_type_id,'DAY',0,0,'IN_HOUSE','SUBS0001',?,?,?," +
                    "now(),now() " +
                    "from rooms where id=?",
                stay,
                java.sql.Timestamp.from(now.minusSeconds(60)),
                java.sql.Timestamp.from(now.plusSeconds(86400)),
                java.sql.Timestamp.from(now.minusSeconds(60)),
                room,
            )
            val guest = guestTokens.issue(stay, hotel, now, now.plusSeconds(86400))
            val paths =
                listOf(
                    "/api/inventory/accommodations/$hotel/guest/items",
                    "/api/task/accommodations/$hotel/tasks",
                    "/api/communication/accommodations/$hotel/channels",
                )
            for (path in paths) call(get(path), guest)
            val uncovered =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf(
                        "months" to 1,
                        "subscriptionId" to assigned["id"].asText(),
                        "expectedRevision" to assigned["revision"].asText(),
                        "planCode" to "CAPACITY_TEST",
                        "accommodationIds" to listOf(second),
                    ),
                )
            assertEquals(
                "SUBSCRIPTION_REQUIRED",
                call(
                    post("$shiftPath/extend").param("minutes", "30").param("expectedEndAt", shiftEnd),
                    employee,
                    status = 403,
                )["code"].asText(),
            )
            call(post("$shiftPath/stop"), employee)
            assertEquals(
                "SUBSCRIPTION_REQUIRED",
                call(post("$shiftPath/start"), employee, mapOf("durationMinutes" to 60), 403)["code"].asText(),
            )
            for (path in paths + "/api/booking/guest/checkout-request") {
                assertEquals("SUBSCRIPTION_REQUIRED", call(get(path), guest, status = 403)["code"].asText())
            }
            for (path in listOf("/api/booking/guest/checkout-request", "/api/analytic/accommodations/$hotel/guest-service-requests")) {
                assertEquals("SUBSCRIPTION_REQUIRED", call(post(path), guest, status = 403)["code"].asText())
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from requests where accommodation_id=?", Int::class.java, hotel))
            assertEquals(0, jdbc.queryForObject("select count(*) from diflow_outbox where accommodation_id=?", Int::class.java, hotel))
            call(
                put("/api/subscriptions/assignments"),
                admin,
                mapOf(
                    "months" to 1,
                    "subscriptionId" to uncovered["id"].asText(),
                    "expectedRevision" to uncovered["revision"].asText(),
                    "planCode" to "CAPACITY_TEST",
                    "accommodationIds" to listOf(hotel, second),
                ),
            )
            // Same guest credential: changing the plan does not destroy the stay or require a replacement QR.
            for (path in paths) call(get(path), guest)
            call(post("/api/analytic/accommodations/$hotel/guest-service-requests"), guest, status = 201)
        }

        @Test fun `an expired subscription locks every operation with SUBSCRIPTION_EXPIRED until Admin renews it`() {
            capacityPlan(rooms = 20, staff = 10)
            val assigned = cover(hotel)
            val startsAt = java.time.Instant.parse(assigned["startsAt"].asText())
            assertEquals(
                startsAt.atZone(com.diid.stayflow.subscription.domain.model.OwnerSubscription.BUSINESS_ZONE).plusMonths(1).toInstant(),
                java.time.Instant.parse(assigned["expiresAt"].asText()),
            )
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id=?", hotel)
            val employee = staff("expiry-staff", hotel, onDuty = true)
            val shiftPath = "/api/staff/accommodations/$hotel/work-shifts/current"
            val shiftEnd = call(get(shiftPath), employee)["shift"]["expectedEndAt"].asText()
            val room = call(post("/api/property/accommodations/$hotel/rooms"), owner, roomInput(hotel, "101"), 201)["id"].asText()
            val now = java.time.Instant.now()
            val stay = "expiry-guest-stay"
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "expiry-guest", hotel, "EXP-GUEST", "Expiry Guest")
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,checked_in_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "select 'expiry-booking',id,'EXP-BOOKING','expiry-guest','DIRECT','CHECKED_IN',?,?,?," +
                    "'OWNER',owner_id,now(),now() from accommodations where id=?",
                java.sql.Timestamp.from(now.minusSeconds(60)),
                java.sql.Timestamp.from(now.plusSeconds(86400)),
                java.sql.Timestamp.from(now.minusSeconds(60)),
                hotel,
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,accommodation_id,booking_id,room_type_id,rate_plan,base_amount,room_total," +
                    "status,code,starts_at,expires_at,checked_in_at,created_at,updated_at) " +
                    "select 'BOOKING',?,id,accommodation_id,'expiry-booking',room_type_id,'DAY',0,0,'IN_HOUSE','EXPR0001'," +
                    "?,?,?,now(),now() from rooms where id=?",
                stay,
                java.sql.Timestamp.from(now.minusSeconds(60)),
                java.sql.Timestamp.from(now.plusSeconds(86400)),
                java.sql.Timestamp.from(now.minusSeconds(60)),
                room,
            )
            val guest = guestTokens.issue(stay, hotel, now, now.plusSeconds(86400))
            val guestPaths =
                listOf(
                    "/api/inventory/accommodations/$hotel/guest/items",
                    "/api/task/accommodations/$hotel/tasks",
                    "/api/communication/accommodations/$hotel/channels",
                )
            for (path in guestPaths) call(get(path), guest)
            // An early renewal continues from the current expiry, keeping the remaining days.
            val early =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf(
                        "subscriptionId" to assigned["id"].asText(),
                        "expectedRevision" to assigned["revision"].asText(),
                        "planCode" to "CAPACITY_TEST",
                        "accommodationIds" to listOf(hotel),
                        "months" to 1,
                    ),
                )
            val firstExpiry = java.time.Instant.parse(assigned["expiresAt"].asText())
            assertEquals(firstExpiry, java.time.Instant.parse(early["startsAt"].asText()))
            assertEquals(
                firstExpiry.atZone(com.diid.stayflow.subscription.domain.model.OwnerSubscription.BUSINESS_ZONE).plusMonths(1).toInstant(),
                java.time.Instant.parse(early["expiresAt"].asText()),
            )
            // The period ended a moment ago; nothing else changed.
            jdbc.update(
                "update owner_subscriptions set starts_at=now()-interval '1 month', expires_at=now()-interval '1 millisecond' where id=?",
                assigned["id"].asText(),
            )
            val lockedAt =
                jdbc
                    .queryForObject(
                        "select expires_at from owner_subscriptions where id=?",
                        java.time.OffsetDateTime::class.java,
                        assigned["id"].asText(),
                    )!!
                    .toInstant()
            for (path in listOf("/api/property/accommodations/$hotel/rooms", "/api/staff/accommodations/$hotel/staff")) {
                val locked = call(get(path), owner, status = 403)
                assertEquals("SUBSCRIPTION_EXPIRED", locked["code"].asText())
                assertEquals(lockedAt, java.time.Instant.parse(locked["params"]["expiresAt"].asText()))
            }
            // The Owner keeps what renewing needs: account, hotel list, inbox and the plan page (below).
            call(get("/api/authentication/me"), owner)
            assertTrue(call(get("/api/property/accommodations"), owner)["items"].any { it["id"].asText() == hotel })
            call(get("/api/notification/accommodations/$hotel/notifications"), owner)
            assertTrue(call(get("/api/authorization/accommodations/$hotel/me"), owner)["permissionCodes"].isEmpty)
            assertEquals(
                "SUBSCRIPTION_EXPIRED",
                call(
                    post("$shiftPath/extend").param("minutes", "30").param("expectedEndAt", shiftEnd),
                    employee,
                    status = 403,
                )["code"].asText(),
            )
            for (path in guestPaths + "/api/booking/guest/checkout-request") {
                val locked = call(get(path), guest, status = 403)
                assertEquals("SUBSCRIPTION_EXPIRED", locked["code"].asText())
                assertEquals(lockedAt, java.time.Instant.parse(locked["params"]["expiresAt"].asText()))
            }
            for (path in listOf("/api/booking/guest/checkout-request", "/api/analytic/accommodations/$hotel/guest-service-requests")) {
                assertEquals("SUBSCRIPTION_EXPIRED", call(post(path), guest, status = 403)["code"].asText())
            }
            // Owner still reaches the StayFlow plan page and sees when it ended.
            val current = call(get("/api/subscriptions/assignments"), owner).single()
            assertEquals(assigned["id"], current["id"])
            call(get("/api/subscriptions/plans"), owner)
            val renewed =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf(
                        "subscriptionId" to assigned["id"].asText(),
                        "expectedRevision" to current["revision"].asText(),
                        "planCode" to "CAPACITY_TEST",
                        "accommodationIds" to listOf(hotel),
                        "months" to 3,
                    ),
                )
            val renewedStart = java.time.Instant.parse(renewed["startsAt"].asText())
            assertTrue(renewedStart.isAfter(now))
            assertEquals(3, renewed["months"].asInt())
            assertEquals(
                renewedStart.atZone(com.diid.stayflow.subscription.domain.model.OwnerSubscription.BUSINESS_ZONE).plusMonths(3).toInstant(),
                java.time.Instant.parse(renewed["expiresAt"].asText()),
            )
            call(get("/api/property/accommodations/$hotel/rooms"), owner)
            for (path in guestPaths) call(get(path), guest)
        }

        @Test fun `an ended plan refuses Staff inbox support own duty and activity but keeps what Owner and sign-out need`() {
            capacityPlan(rooms = 20, staff = 10)
            val assigned = cover(hotel)
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id=?", hotel)
            val employee = staff("lock-gap-staff", hotel, onDuty = true)
            val inbox = "/api/notification/accommodations/$hotel/notifications"
            val device = "/api/notification/accommodations/$hotel/push/devices/android-lock-gap"
            val shiftPath = "/api/staff/accommodations/$hotel/work-shifts/current"
            val tickets = "/api/support/accommodations/$hotel/tickets"
            val staffReads =
                listOf(
                    inbox,
                    "$inbox/unread-count",
                    shiftPath,
                    "/api/staff/accommodations/$hotel/activities?staffId=lock-gap-staff",
                    tickets,
                )
            for (path in staffReads) call(get(path), employee)
            call(put(device), employee, mapOf("token" to "synthetic-registration-token-lock-gap-before-0123456789"))
            val ticket = call(post(tickets), employee, mapOf("category" to "USAGE", "content" to "Before"), 201)["id"].asText()
            jdbc.update(
                "update owner_subscriptions set starts_at=now()-interval '1 month', expires_at=now()-interval '1 millisecond' where id=?",
                assigned["id"].asText(),
            )
            // Staff are refused wherever the plan decides; the code selects the client's existing plan popup.
            for (path in staffReads + "$tickets/$ticket" + "$tickets/$ticket/messages") {
                assertEquals("SUBSCRIPTION_EXPIRED", call(get(path), employee, status = 403)["code"].asText(), path)
            }
            for (write in listOf(post("$inbox/read-all"), post(tickets), put(device))) {
                assertEquals(
                    "SUBSCRIPTION_EXPIRED",
                    call(write, employee, mapOf("token" to "x", "category" to "USAGE", "content" to "x"), 403)["code"].asText(),
                )
            }
            // The Owner keeps the inbox, where the expiry reminder lives, and support to ask about renewing.
            call(get(inbox), owner)
            call(get("$inbox/unread-count"), owner)
            call(get(tickets), owner)
            call(get("$tickets/$ticket"), owner)
            call(
                put("/api/notification/accommodations/$hotel/push/devices/android-lock-gap-owner"),
                owner,
                mapOf("token" to "synthetic-registration-token-lock-gap-owner-0123456789"),
            )
            // A Staff mid-shift can still unregister the device on sign-out and end the shift.
            call(post("$device/revoke"), employee)
            call(post("$shiftPath/stop"), employee)
        }

        @Test fun `a hotel with no plan refuses its Staff the same surfaces with SUBSCRIPTION_REQUIRED and keeps the Owner inbox`() {
            val employee = staff("no-plan-staff", hotel)
            val inbox = "/api/notification/accommodations/$hotel/notifications"
            val tickets = "/api/support/accommodations/$hotel/tickets"
            for (path in listOf(inbox, "$inbox/unread-count", "/api/staff/accommodations/$hotel/work-shifts/current", tickets)) {
                assertEquals("SUBSCRIPTION_REQUIRED", call(get(path), employee, status = 403)["code"].asText(), path)
            }
            assertEquals(
                "SUBSCRIPTION_REQUIRED",
                call(get("/api/staff/accommodations/$hotel/activities?staffId=no-plan-staff"), employee, status = 403)["code"].asText(),
            )
            call(get(inbox), owner)
            call(get(tickets), owner)
        }

        @Test fun `the expiry reminder reaches the Owner and the managing Agency once per period`() {
            capacityPlan(rooms = 20, staff = 10)
            val assigned = cover(hotel)
            val id = assigned["id"].asText()
            assertEquals(0, reminders.execute())
            jdbc.update(
                "update owner_subscriptions set starts_at=now()-interval '1 month', expires_at=now()+interval '23 hours' where id=?",
                id,
            )
            assertEquals(1, reminders.execute())
            assertEquals(0, reminders.execute())
            val ownerRows =
                jdbc.queryForList(
                    "select kind,accommodation_id,process_id,params->>'propertyName' as name from owner_notifications where accommodation_id=?",
                    hotel,
                )
            assertEquals(1, ownerRows.size)
            assertEquals("SUBSCRIPTION_EXPIRING", ownerRows.single()["kind"])
            assertEquals(null, ownerRows.single()["process_id"])
            val agencyRows =
                jdbc.queryForList(
                    "select agency_id,target_id,accommodation_id from agency_notifications where kind='SUBSCRIPTION_EXPIRING'",
                )
            assertEquals(listOf(agencyAccountId), agencyRows.map { it["agency_id"] })
            assertEquals(hotel, agencyRows.single()["target_id"])
            assertEquals(hotel, agencyRows.single()["accommodation_id"])
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from agency_notifications where kind='SUBSCRIPTION_EXPIRING' and agency_id=?",
                    Int::class.java,
                    otherAgencyAccountId,
                ),
            )
            val owned = call(get("/api/notification/accommodations/$hotel/notifications"), owner)["items"]
            assertTrue(owned.any { it["kind"].asText() == "SUBSCRIPTION_EXPIRING" })
            // Admin renews: the new period is reminded again when it nears its end.
            val current = call(get("/api/subscriptions/assignments"), owner).single()
            val renewed =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf(
                        "months" to 1,
                        "subscriptionId" to id,
                        "expectedRevision" to current["revision"].asText(),
                        "planCode" to "CAPACITY_TEST",
                        "accommodationIds" to listOf(hotel),
                    ),
                )
            // Renewed before the lock, the new period starts where the reminded one ends.
            assertEquals(java.time.Instant.parse(current["expiresAt"].asText()), java.time.Instant.parse(renewed["startsAt"].asText()))
            assertEquals(0, reminders.execute())
            jdbc.update(
                "update owner_subscriptions set starts_at=now()-interval '1 month', expires_at=now()+interval '2 hours' where id=?",
                id,
            )
            assertEquals(1, reminders.execute())
            assertEquals(
                2,
                jdbc.queryForObject("select count(*) from owner_notifications where accommodation_id=?", Int::class.java, hotel),
            )
        }

        @Test fun `hotel identity conflicts return domain 409 for both provisioning directions and profile updates`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            val base = "/api/staff/accommodations/$hotel/staff"

            fun staffInput(email: String) =
                mapOf(
                    "name" to "Team member",
                    "email" to email,
                    "password" to password,
                    "roleCode" to "housekeeper",
                )
            val staffConflict = call(post(base), owner, staffInput(" OWNER@EXAMPLE.TEST "), 409)
            assertEquals("STAFF_EMAIL_EXISTS", staffConflict["code"].asText())
            val staff = call(post(base), owner, staffInput("inactive@example.test"), 201)["id"].asText()
            call(put("$base/$staff/status"), owner, mapOf("active" to false))
            val ownerConflict = call(post("/api/property/accommodations"), agency, customer("COLLISION", "inactive@example.test"), 409)
            assertEquals("PROPERTY_CUSTOMER_EMAIL_EXISTS", ownerConflict["code"].asText())
            val updateConflict = call(put("$base/$staff"), owner, mapOf("name" to "Team member", "email" to "owner@example.test"), 409)
            assertEquals("STAFF_EMAIL_EXISTS", updateConflict["code"].asText())
            assertEquals(
                "inactive@example.test",
                jdbc.queryForObject("select email from accommodation_staffs where id=?", String::class.java, staff),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from accommodations where code='COLLISION'", Int::class.java))
            assertEquals(2, jdbc.queryForObject("select count(*) from hotel_login_emails", Int::class.java))
        }

        private fun identityOf(email: String) =
            jdbc.queryForObject("select id from auth_login_identities where email=?", String::class.java, email)

        private fun identityHash(email: String) =
            jdbc.queryForObject("select password_hash from auth_login_identities where email=?", String::class.java, email)

        private fun identityCount() = jdbc.queryForObject("select count(*) from auth_login_identities", Int::class.java)!!

        private fun consoleRoles(
            email: String,
            password: String,
            status: Int = 200,
        ) = call(
            post("/api/authentication/console/accounts/resolve"),
            body = mapOf("email" to email, "password" to password),
            status = status,
        )

        @Test fun `accounts created for an email that already signs in link to that login and keep its password`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            val typed = "typed-other-password-9"
            val base = "/api/staff/accommodations/$hotel/staff"
            val ownerLogin = identityOf("owner@example.test")
            val ownerHash = identityHash("owner@example.test")
            val identities = identityCount()

            // Agency member on the login of a hotel Owner.
            val member = call(post("/api/agency/workspace/members"), agency, memberInput("Owner@Example.test") + ("password" to typed), 201)
            assertTrue(member["usesExistingLogin"].asBoolean())
            assertEquals(
                ownerLogin,
                jdbc.queryForObject(
                    "select login_identity_id from auth_agency_credentials where agency_account_id=?",
                    String::class.java,
                    member["accountId"].asText(),
                ),
            )
            assertEquals(
                listOf("AGENCY", "OWNER"),
                consoleRoles("owner@example.test", password)["roles"].map { it["type"].asText() }.sorted(),
            )
            consoleRoles("owner@example.test", typed, 401)
            signIn("AGENCY", "owner@example.test")

            // Staff member on the login of an Agency account.
            val agencyLogin = identityOf("agency@example.test")
            val agencyHash = identityHash("agency@example.test")
            val staff =
                call(
                    post(base),
                    owner,
                    mapOf("name" to "Team", "email" to "AGENCY@example.test", "password" to typed, "roleCode" to "housekeeper"),
                    201,
                )
            assertTrue(staff["usesExistingLogin"].asBoolean())
            assertEquals(
                agencyLogin,
                jdbc.queryForObject(
                    "select login_identity_id from auth_staff_credentials where staff_id=?",
                    String::class.java,
                    staff["id"].asText(),
                ),
            )
            assertEquals(
                listOf("AGENCY", "STAFF"),
                consoleRoles("agency@example.test", password)["roles"].map { it["type"].asText() }.sorted(),
            )
            consoleRoles("agency@example.test", typed, 401)
            signIn("STAFF", "agency@example.test")

            // Owner of a new hotel on the login of another Agency's account.
            val otherLogin = identityOf("other@example.test")
            val otherHash = identityHash("other@example.test")
            val linked = call(post("/api/property/accommodations"), agency, customer("LINKED", "other@example.test", typed), 201)
            assertTrue(linked["usesExistingLogin"].asBoolean())
            assertEquals(
                otherLogin,
                jdbc.queryForObject(
                    "select login_identity_id from accommodation_owner where email=?",
                    String::class.java,
                    "other@example.test",
                ),
            )
            signIn("OWNER", "other@example.test")

            assertEquals(identities, identityCount())
            assertEquals(ownerHash, identityHash("owner@example.test"))
            assertEquals(agencyHash, identityHash("agency@example.test"))
            assertEquals(otherHash, identityHash("other@example.test"))
        }

        @Test fun `accounts created for a new email open their own login and only the create response says so`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            val base = "/api/staff/accommodations/$hotel/staff"
            val identities = identityCount()

            val agencyOrganization =
                call(
                    post("/api/agency/organizations"),
                    admin,
                    mapOf("name" to "Fresh Agency", "email" to "fresh-agency@example.test", "password" to password),
                    201,
                )
            val member = call(post("/api/agency/workspace/members"), agency, memberInput("fresh-member@example.test"), 201)
            val staff =
                call(
                    post(base),
                    owner,
                    mapOf("name" to "Team", "email" to "fresh-staff@example.test", "password" to password, "roleCode" to "housekeeper"),
                    201,
                )
            val customer = call(post("/api/property/accommodations"), agency, customer("FRESH", "fresh-owner@example.test"), 201)

            for (created in listOf(agencyOrganization, member, staff, customer)) {
                assertTrue(created.has("usesExistingLogin"))
                assertFalse(created["usesExistingLogin"].asBoolean())
            }
            assertEquals(identities + 4, identityCount())
            signIn("STAFF", "fresh-staff@example.test")
            assertFalse(call(get(base), owner)["items"].any { it.has("usesExistingLogin") })
            assertFalse(call(get("/api/agency/workspace"), agency)["members"].any { it.has("usesExistingLogin") })
            assertFalse(call(get("/api/property/accommodations/${customer["id"].asText()}"), agency).has("usesExistingLogin"))
            val existingOwnerHotel =
                call(
                    post("/api/property/accommodations"),
                    agency,
                    mapOf(
                        "accommodation" to mapOf("name" to "Second", "code" to "SECOND", "type" to "hotel"),
                        "ownerId" to customer["ownerId"].asText(),
                    ),
                    201,
                )
            assertFalse(existingOwnerHotel.has("usesExistingLogin"))
        }

        @Test fun `account creation keeps refusing the same role and Owner with Staff on one email and leaves the login untouched`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            val base = "/api/staff/accommodations/$hotel/staff"
            val typed = "typed-other-password-9"
            call(
                post(base),
                owner,
                mapOf("name" to "Team", "email" to "agency@example.test", "password" to typed, "roleCode" to "housekeeper"),
                201,
            )
            val identities = identityCount()
            val hashes = listOf("owner@example.test", "agency@example.test").map(::identityHash)
            val hotels = jdbc.queryForObject("select count(*) from accommodations", Int::class.java)

            fun refused(
                request: AbstractMockHttpServletRequestBuilder<*>,
                token: String,
                body: Any,
                code: String,
            ) = assertEquals(code, call(request, token, body, 409)["code"].asText())

            // The same role on one email.
            refused(
                post("/api/property/accommodations"),
                agency,
                customer("TWICE", "owner@example.test", typed),
                "PROPERTY_CUSTOMER_EMAIL_EXISTS",
            )
            refused(
                post("/api/agency/workspace/members"),
                agency,
                memberInput("agency@example.test") + ("password" to typed),
                "AGENCY_EMAIL_EXISTS",
            )
            refused(
                post("/api/agency/organizations"),
                admin,
                mapOf("name" to "Twice", "email" to "other@example.test", "password" to typed),
                "AGENCY_EMAIL_EXISTS",
            )
            refused(
                post(base),
                owner,
                mapOf("name" to "Team", "email" to "agency@example.test", "password" to typed, "roleCode" to "housekeeper"),
                "STAFF_EMAIL_EXISTS",
            )
            // A hotel Owner and a hotel Staff never share an email, whichever was created first.
            refused(
                post("/api/property/accommodations"),
                agency,
                customer("STAFF-MAIL", "agency@example.test", typed),
                "PROPERTY_CUSTOMER_EMAIL_EXISTS",
            )
            refused(
                post(base),
                owner,
                mapOf("name" to "Team", "email" to "owner@example.test", "password" to typed, "roleCode" to "housekeeper"),
                "STAFF_EMAIL_EXISTS",
            )

            assertEquals(identities, identityCount())
            assertEquals(hashes, listOf("owner@example.test", "agency@example.test").map(::identityHash))
            assertEquals(hotels, jdbc.queryForObject("select count(*) from accommodations", Int::class.java))
        }

        @Test fun `subscribed hotel has all required statuses and Owner can create its first room without PMS`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            val base = "/api/property/accommodations/$hotel"
            val statuses = call(get("$base/room-statuses"), owner)["items"]
            assertEquals(setOf("READY", "OCCUPIED", "DIRTY", "MAINTENANCE"), statuses.map { it["code"].asText() }.toSet())
            assertTrue(statuses.all { it["isActive"].asBoolean() })
            // R7-android-25: the hotel's staff open the app to its default channels, not an empty list.
            assertEquals(
                listOf("Lễ tân", "Buồng phòng", "Toàn khách sạn"),
                jdbc.queryForList(
                    "select name from communication_channels where accommodation_id=? and request_id is null and is_active order by sort_order",
                    String::class.java,
                    hotel,
                ),
            )
            val ready = statuses.single { it["code"].asText() == "READY" }
            val floor = call(post("$base/floors"), owner, mapOf("code" to "F1", "name" to "Tầng 1"), 201)
            val type =
                call(
                    post("$base/room-types"),
                    owner,
                    mapOf(
                        "code" to "STANDARD",
                        "name" to "Standard",
                        "standardAdult" to 1,
                        "standardChildren" to 0,
                        "maxAdult" to 2,
                        "maxChildren" to 0,
                    ),
                    201,
                )
            val room =
                call(
                    post("$base/rooms"),
                    owner,
                    mapOf(
                        "code" to "101",
                        "floorId" to floor["id"].asText(),
                        "roomTypeId" to type["id"].asText(),
                        "roomStatusId" to ready["id"].asText(),
                    ),
                    201,
                )
            assertEquals(ready["id"], room["roomStatusId"])
        }

        @Test fun `a new Owner's first hotel starts a 30-day Business trial and a later hotel of that Owner gets no second one`() {
            val fresh =
                call(
                    post("/api/property/accommodations"),
                    agency,
                    customer("TRIAL", "trial-owner@example.test"),
                    201,
                )["id"].asText()
            val trialOwner = signIn("OWNER", "trial-owner@example.test")
            val ownerId = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, fresh)!!

            val trial =
                jdbc.queryForMap(
                    "select s.* from owner_subscriptions s join subscription_properties p on p.subscription_id=s.id where p.accommodation_id=?",
                    fresh,
                )
            assertEquals("TRIAL", trial["plan_code"])
            assertEquals(ownerId, trial["owner_id"])
            assertEquals(listOf(1, 100, 50), listOf("property", "room", "staff").map { (trial["contract_${it}_limit"] as Number).toInt() })
            assertEquals(0L, trial["agreed_amount"])
            val starts = (trial["starts_at"] as java.sql.Timestamp).toInstant()
            assertEquals(
                java.time.Duration.ofDays(30),
                java.time.Duration.between(starts, (trial["expires_at"] as java.sql.Timestamp).toInstant()),
            )
            assertEquals(
                trial["id"],
                jdbc.queryForObject("select subscription_id from owner_trials where owner_id=?", String::class.java, ownerId),
            )

            // The Owner works at once: Business scope, nobody had to assign anything.
            call(get("/api/property/accommodations/$fresh/rooms"), trialOwner)
            val listed = call(get("/api/subscriptions/assignments"), trialOwner).single()
            assertEquals("TRIAL", listed["planCode"].asText())
            assertEquals(listOf(fresh), listed["accommodationIds"].map { it.asText() })

            // The trial is once per Owner: a later hotel is not covered and gets no new trial.
            val later =
                call(
                    post("/api/property/accommodations"),
                    agency,
                    mapOf("accommodation" to mapOf("name" to "Later", "code" to "LATER", "type" to "hotel"), "ownerId" to ownerId),
                    201,
                )["id"].asText()
            assertEquals(
                "SUBSCRIPTION_REQUIRED",
                call(get("/api/property/accommodations/$later/rooms"), trialOwner, status = 403)["code"].asText(),
            )
            assertEquals(1, jdbc.queryForObject("select count(*) from owner_trials where owner_id=?", Int::class.java, ownerId))
            assertEquals(1, jdbc.queryForObject("select count(*) from owner_subscriptions where owner_id=?", Int::class.java, ownerId))
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from subscription_properties where accommodation_id=?", Int::class.java, later),
            )

            // The plan belongs to the Owner: the hotel it does not cover yet still sees that one plan, for the Owner and its Agency.
            for (viewer in listOf(trialOwner, agency)) {
                assertEquals(
                    trial["id"],
                    call(get("/api/subscriptions/assignments?accommodationId=$later"), viewer).single()["id"].asText(),
                )
            }
        }

        @Test fun `a paid plan bought during the trial ends it at activation and starts then at the full price`() {
            publishSelectionCatalog()
            val fresh =
                call(
                    post("/api/property/accommodations"),
                    agency,
                    customer("STACK", "stack-owner@example.test"),
                    201,
                )["id"].asText()
            val stackOwner = signIn("OWNER", "stack-owner@example.test")
            val trial = call(get("/api/subscriptions/assignments"), stackOwner).single()
            val trialEnd = java.time.Instant.parse(trial["expiresAt"].asText())
            val asked =
                java.time.Instant
                    .now()
                    .truncatedTo(java.time.temporal.ChronoUnit.MILLIS)
            val input =
                selectionInput(emptyList(), "BASE", listOf(fresh)) +
                    mapOf("subscriptionId" to trial["id"].asText(), "expectedRevision" to trial["revision"].asText())

            val quote = call(post("/api/subscriptions/quote"), stackOwner, input)
            val quotedStart = java.time.Instant.parse(quote["startsAt"].asText())
            assertTrue(!quotedStart.isBefore(asked) && quotedStart.isBefore(trialEnd), "the quote starts now, not after the trial")
            assertEquals("TRIAL", quote["replacedPlan"]["code"].asText(), "the quote names the plan the purchase replaces")
            val submitted =
                call(post("/api/subscriptions/requests"), stackOwner, input + mapOf("expectedQuote" to quote["token"].asText()), 201)
            val id = submitted["id"].asText()
            val forwarded =
                call(post("/api/subscriptions/requests/$id/forward"), agency, mapOf("expectedRevision" to submitted["revision"].asText()))
            val activated =
                call(
                    post("/api/subscriptions/requests/$id/activate"),
                    admin,
                    mapOf("expectedRevision" to forwarded["revision"].asText(), "agreedAmount" to 2500),
                )

            assertEquals(trial["id"], activated["id"], "the trial subscription itself becomes the paid one")
            assertEquals("BASE", activated["planCode"].asText())
            val start = java.time.Instant.parse(activated["startsAt"].asText())
            assertTrue(
                !start.isBefore(asked) && start.isBefore(trialEnd),
                "the paid plan starts at activation, the rest of the trial is dropped",
            )
            assertEquals(
                start.atZone(com.diid.stayflow.subscription.domain.model.OwnerSubscription.BUSINESS_ZONE).plusMonths(1).toInstant(),
                java.time.Instant.parse(activated["expiresAt"].asText()),
            )
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from owner_trials where subscription_id=?", Int::class.java, trial["id"].asText()),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from owner_subscriptions where owner_id=(select owner_id from accommodations where id=?)",
                    Int::class.java,
                    fresh,
                ),
            )
        }

        @Test fun `failure starting the trial rolls back the new customer, hotel and trial`() {
            jdbc.execute("alter table owner_trials add constraint test_trial_failure check (false) not valid")
            try {
                call(post("/api/property/accommodations"), agency, customer("TRIAL-FAIL", "trial-rollback@example.test"), 409)
                assertEquals(
                    0,
                    jdbc.queryForObject(
                        "select count(*) from accommodation_owner where email='trial-rollback@example.test'",
                        Int::class.java,
                    ),
                )
                assertEquals(0, jdbc.queryForObject("select count(*) from accommodations where code='TRIAL-FAIL'", Int::class.java))
                assertEquals(0, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
            } finally {
                jdbc.execute("alter table owner_trials drop constraint test_trial_failure")
            }
        }

        @Test fun `failure initializing statuses rolls back the new customer and hotel`() {
            val before = jdbc.queryForObject("select count(*) from room_statuses", Int::class.java)
            jdbc.execute("alter table room_statuses add constraint test_status_initialization_failure check (code <> 'DIRTY') not valid")
            try {
                call(post("/api/property/accommodations"), agency, customer("STATUS-FAIL", "status-rollback@example.test"), 409)
                assertEquals(
                    0,
                    jdbc.queryForObject(
                        "select count(*) from accommodation_owner where email='status-rollback@example.test'",
                        Int::class.java,
                    ),
                )
                assertEquals(0, jdbc.queryForObject("select count(*) from accommodations where code='STATUS-FAIL'", Int::class.java))
                assertEquals(before, jdbc.queryForObject("select count(*) from room_statuses", Int::class.java))
            } finally {
                jdbc.execute("alter table room_statuses drop constraint test_status_initialization_failure")
            }
        }

        @Test fun `only agency creates customer hotel atomically and scopes customer reads`() {
            call(post("/api/property/accommodations"), admin, customer("ADMIN", "admin-owner@example.test"), 403)
            call(post("/api/property/accommodations"), owner, customer("OWNER", "another-owner@example.test"), 403)
            call(get("/api/property/accommodations/$hotel"), otherAgency, status = 404)
            assertEquals(0, call(get("/api/property/accommodations"), otherAgency)["items"].size())
            call(post("/api/property/accommodations"), agency, customer("HOTEL", "rollback@example.test"), 409)
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from accommodation_owner where email='rollback@example.test'", Int::class.java),
            )
            call(
                post("/api/agency/organizations"),
                agency,
                mapOf("name" to "Forbidden", "email" to "forbidden@example.test", "password" to password),
                403,
            )
        }

        @Test fun `Agency adds a hotel for its existing Owner but cannot adopt another Agencys customer`() {
            val ownerId = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, hotel)!!
            val request = mapOf("accommodation" to mapOf("name" to "Second", "code" to "SECOND", "type" to "hotel"), "ownerId" to ownerId)
            val created = call(post("/api/property/accommodations"), agency, request, 201)
            // seed removed this suite's Owner trial and its ledger entry, so this hotel started a new one; remove it too.
            dropTrial()
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel, created["id"].asText())
            assertEquals(4, call(get("/api/property/accommodations/${created["id"].asText()}/room-statuses"), owner)["items"].size())
            assertEquals(ownerId, created["ownerId"].asText())
            assertEquals(agencyId, created["agencyId"].asText())
            assertEquals(1, jdbc.queryForObject("select count(*) from accommodation_owner", Int::class.java))
            call(post("/api/property/accommodations"), otherAgency, request, 404)
            call(post("/api/property/accommodations"), agency, customer("AMBIGUOUS", "new@example.test") + ("ownerId" to ownerId), 400)
            jdbc.update("update accommodation_owner set is_active=false where id=?", ownerId)
            call(post("/api/property/accommodations"), agency, request, 404)
        }

        @Test fun `creation rejects a split Owner including unassigned siblings but ignores deleted history`() {
            val second = secondProperty()
            val ownerId = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, hotel)!!
            val request = mapOf("accommodation" to mapOf("name" to "Third", "code" to "THIRD", "type" to "hotel"), "ownerId" to ownerId)
            for (organization in listOf(otherAgencyId, null)) {
                jdbc.update("update accommodations set agency_id=? where id=?", organization, second)
                val error = call(post("/api/property/accommodations"), agency, request, 409)
                assertEquals("PROPERTY_OWNER_AGENCY_MISMATCH", error["code"].asText())
                assertEquals(2, jdbc.queryForObject("select count(*) from accommodations", Int::class.java))
            }
            jdbc.update("update accommodations set deleted_at=now() where id=?", second)
            call(post("/api/property/accommodations"), agency, request, 201)
            assertTrue(jdbc.queryForMap("select agency_id from accommodations where id=?", second)["agency_id"] == null)
        }

        @Test fun `whole organization transfer preserves all live siblings and leaves deleted hotels unchanged`() {
            val second = secondProperty()
            val historic = secondProperty("HISTORIC")
            jdbc.update("update accommodations set deleted_at=now() where id=?", historic)
            call(
                put("/api/agency/organizations/$agencyId/status"),
                admin,
                mapOf("active" to false, "transferToAgencyId" to otherAgencyId),
            )
            assertEquals(
                listOf(otherAgencyId, otherAgencyId),
                jdbc.queryForList("select agency_id from accommodations where id in (?,?)", String::class.java, hotel, second),
            )
            assertEquals(agencyId, jdbc.queryForObject("select agency_id from accommodations where id=?", String::class.java, historic))
        }

        @Test fun `concurrent onboarding and organization transfer cannot split an Owner`() {
            secondProperty()
            val ownerId = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, hotel)!!
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val creation =
                    pool.submit(
                        java.util.concurrent.Callable {
                            assertTrue(start.await(5, java.util.concurrent.TimeUnit.SECONDS))
                            mvc
                                .perform(
                                    post("/api/property/accommodations")
                                        .header("Authorization", "Bearer $agency")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(
                                            json.writeValueAsString(
                                                mapOf(
                                                    "accommodation" to
                                                        mapOf(
                                                            "name" to "Concurrent",
                                                            "code" to "CONCURRENT",
                                                            "type" to "hotel",
                                                        ),
                                                    "ownerId" to ownerId,
                                                ),
                                            ),
                                        ),
                                ).andReturn()
                                .response.status
                        },
                    )
                val transfer =
                    pool.submit(
                        java.util.concurrent.Callable {
                            assertTrue(start.await(5, java.util.concurrent.TimeUnit.SECONDS))
                            call(
                                put("/api/agency/organizations/$agencyId/status"),
                                admin,
                                mapOf("active" to false, "transferToAgencyId" to otherAgencyId),
                            )
                        },
                    )
                start.countDown()
                val status = creation.get(20, java.util.concurrent.TimeUnit.SECONDS)
                transfer.get(20, java.util.concurrent.TimeUnit.SECONDS)
                assertTrue(status in setOf(201, 401, 403, 404), "Creation either commits before transfer or loses Agency access: $status")
                val organizations =
                    jdbc.queryForList(
                        "select agency_id from accommodations where owner_id=? and deleted_at is null",
                        String::class.java,
                        ownerId,
                    )
                assertEquals(if (status == 201) 3 else 2, organizations.size)
                assertEquals(setOf(otherAgencyId), organizations.toSet())
            } finally {
                pool.shutdownNow()
            }
        }

        @Test fun `transfer of a split Owner fails with the public code and rolls back organization and hotels`() {
            val second = secondProperty()
            val thirdAgencyId =
                call(
                    post("/api/agency/organizations"),
                    admin,
                    mapOf("name" to "Third", "email" to "third@example.test", "password" to password),
                    201,
                )["id"].asText()
            for (organization in listOf(thirdAgencyId, null)) {
                jdbc.update("update accommodations set agency_id=? where id=?", organization, second)
                val error =
                    call(
                        put("/api/agency/organizations/$agencyId/status"),
                        admin,
                        mapOf("active" to false, "transferToAgencyId" to otherAgencyId),
                        409,
                    )
                assertEquals("PROPERTY_OWNER_AGENCY_MISMATCH", error["code"].asText())
                assertEquals(agencyId, jdbc.queryForObject("select agency_id from accommodations where id=?", String::class.java, hotel))
                assertTrue(jdbc.queryForObject("select is_active from agency_organizations where id=?", Boolean::class.java, agencyId)!!)
            }
        }

        @Test fun `client lists name each Owner with the contact they registered and other lists keep the id`() {
            jdbc.update("update accommodation_owner set phone='0901234567' where email='owner@example.test'")
            for (manager in listOf(agency, admin)) {
                val listed = call(get("/api/property/accommodations"), manager)["items"].single()
                assertEquals(hotel, listed["id"].asText())
                assertEquals("Owner", listed["owner"]["name"].asText())
                assertEquals("owner@example.test", listed["owner"]["email"].asText())
                assertEquals("0901234567", listed["owner"]["phone"].asText())
            }
            assertEquals(0, call(get("/api/property/accommodations"), otherAgency)["items"].size())
            // The Owner's own list and a single read keep the id only.
            assertTrue(call(get("/api/property/accommodations"), owner)["items"].single()["owner"].isNull)
            assertTrue(call(get("/api/property/accommodations/$hotel"), agency)["owner"].isNull)
        }

        @Test fun `Agency sets an IANA time zone when creating a hotel and the default applies when omitted`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            assertEquals("Asia/Ho_Chi_Minh", call(get("/api/property/accommodations/$hotel"), owner)["timeZone"].asText())
            val ownerId = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, hotel)!!

            fun request(
                code: String,
                zone: String,
            ) = mapOf("accommodation" to mapOf("name" to code, "code" to code, "type" to "hotel", "timeZone" to zone), "ownerId" to ownerId)
            val created = call(post("/api/property/accommodations"), agency, request("BANGKOK", "Asia/Bangkok"), 201)
            assertEquals("Asia/Bangkok", created["timeZone"].asText())
            // A hotel without a chosen PMS runs StayFlow natively and starts accounting tracking at creation.
            assertEquals("StayFlow", created["pmsProfileId"].asText())
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from finance_business_days where accommodation_id=? and closed_at is null",
                    Int::class.java,
                    created["id"].asText(),
                ),
            )
            val rejected = call(post("/api/property/accommodations"), agency, request("OFFSET", "+07:00"), 400)
            assertEquals("PROPERTY_INVALID_INPUT", rejected["code"].asText())
            assertEquals("timeZone", rejected["params"]["field"].asText())
            assertEquals(0, jdbc.queryForObject("select count(*) from accommodations where code='OFFSET'", Int::class.java))
        }

        @Test fun `handoff keeps conversation but removes former handlers mutation authority`() {
            val base = "/api/support/accommodations/$hotel/tickets"
            val ticket = call(post(base), owner, mapOf("category" to "USAGE", "content" to "Help"), 201)
            val id = ticket["id"].asText()
            assertEquals("AGENCY", ticket["handlingParty"].asText())
            call(get("$base/$id"), otherAgency, status = 404)
            call(put("$base/$id/status"), owner, mapOf("status" to "ACCEPTED"), 403)
            call(put("$base/$id/status"), agency, mapOf("status" to "ACCEPTED"))
            call(post("$base/$id/messages"), agency, mapOf("content" to "Investigating"), 201)
            val transfer = call(put("$base/$id/handling-party"), agency, mapOf("handlingParty" to "ADMIN"))
            assertEquals("USAGE", transfer["category"].asText())
            assertEquals("ACCEPTED", transfer["status"].asText())
            call(post("$base/$id/messages"), agency, mapOf("content" to "Forbidden"), 403)
            call(post("$base/$id/messages"), admin, mapOf("content" to "Fixed"), 201)
            assertEquals(2, call(get("$base/$id/messages"), owner)["items"].size())
            call(put("$base/$id/status"), admin, mapOf("status" to "COMPLETED"))
            call(put("$base/$id/handling-party"), admin, mapOf("handlingParty" to "AGENCY"), 409)
        }

        @Test fun `a hotel's agency handles every category first, one without goes to Admin, and reassignment moves access`() {
            val base = "/api/support/accommodations/$hotel/tickets"
            for (category in listOf("BUG", "TECHNICAL", "FEEDBACK", "USAGE", "OTHER")) {
                assertEquals(
                    "AGENCY",
                    call(post(base), owner, mapOf("category" to category, "content" to "Details"), 201)["handlingParty"].asText(),
                    category,
                )
            }
            // Every hotel has an Agency: a missing one is an invariant violation, not a reason to route to Admin.
            jdbc.update("update accommodations set agency_id=null where id=?", hotel)
            for (category in listOf("OTHER", "USAGE")) {
                assertEquals(
                    "ADMIN",
                    call(post(base), owner, mapOf("category" to category, "content" to "Help"), 201)["handlingParty"].asText(),
                    category,
                )
            }
            jdbc.update("update accommodations set agency_id=? where id=?", otherAgencyId, hotel)
            call(get(base), agency, status = 404)
            // Readable codes count up per hotel within the year of the hotel's local date, as booking codes do; a
            // refused ticket takes no number.
            assertEquals(
                (1..7).map { ticketCode(it) },
                call(get(base), otherAgency)["items"].map { it["code"].asText() }.sorted(),
            )
        }

        /** Ticket code numbered [sequence] this year in the Asia/Ho_Chi_Minh hotels and Agencies the tests create. */
        private fun ticketCode(sequence: Int) =
            "TK%02d-%04d".format(
                java.time.LocalDate
                    .now(java.time.ZoneId.of("Asia/Ho_Chi_Minh"))
                    .year % 100,
                sequence,
            )

        private fun staff(
            id: String,
            scope: String,
            onDuty: Boolean = false,
        ): String {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) values (?,?,?,?,true,now(),now())",
                id,
                scope,
                "$id@example.test",
                id,
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) values (?,?,?,now(),now())",
                id,
                scope,
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash(password)),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) values (?,?,0,now(),now())",
                id,
                scope,
            )
            val login = verifiedSignIn("STAFF", "$id@example.test", password, scope)
            val accessToken = login["accessToken"].asText()
            // Sign-in and an active operational shift do not depend on the plan; the plan gates what the staff then does.
            if (onDuty) startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }

        @Test fun `ticket contact follows original owner profile and missing sender remains readable`() {
            val base = "/api/support/accommodations/$hotel/tickets"
            val created = call(post(base), owner, mapOf("category" to "USAGE", "content" to "Contact owner"), 201)
            val id = created["id"].asText()
            assertEquals("owner@example.test", created["senderEmail"].asText())
            assertTrue(created["senderPhone"].isNull)
            jdbc.update("update accommodation_owner set phone=? where id=?", "0903456789", created["senderId"].asText())
            assertEquals("0903456789", call(get("$base/$id"), agency)["senderPhone"].asText())
            call(get("$base/$id"), otherAgency, status = 404)
            jdbc.update("update support_tickets set sender_id=? where id=?", "removed-owner", id)
            val missing = call(get("$base/$id"), agency)
            assertTrue(missing["senderName"].isNull)
            assertTrue(missing["senderEmail"].isNull)
            assertTrue(missing["senderPhone"].isNull)
        }

        @Test fun `staff share all hotel tickets and inbox excludes other agencies and hotels`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            val first = staff("first", hotel)
            val second = staff("second", hotel)
            val otherHotel =
                call(
                    post("/api/property/accommodations"),
                    otherAgency,
                    customer("OTHER", "other-owner@example.test"),
                    201,
                )["id"].asText()
            val foreign = staff("foreign", otherHotel)
            val base = "/api/support/accommodations/$hotel/tickets"
            val created =
                call(
                    post(base),
                    first,
                    mapOf(
                        "category" to "BUG",
                        "content" to "Staff bug",
                        "senderType" to "OWNER",
                        "senderId" to "spoofed",
                    ),
                    201,
                )
            assertEquals("STAFF", created["senderType"].asText())
            assertEquals("first", created["senderId"].asText())
            // R7-20: the author is named, not only by role, for the hotel and for the Agency reading it.
            assertEquals("first", created["senderName"].asText())
            assertEquals("first@example.test", created["senderEmail"].asText())
            assertTrue(created["senderPhone"].isNull)
            jdbc.update(
                "update accommodation_staffs set name=?, phone=? where id=? and accommodation_id=?",
                "Updated sender",
                "0901234567",
                "first",
                hotel,
            )
            val current = call(get("$base/${created["id"].asText()}"), agency)
            assertEquals("Updated sender", current["senderName"].asText())
            assertEquals("0901234567", current["senderPhone"].asText())
            assertEquals("first@example.test", current["senderEmail"].asText())
            assertEquals("0901234567", call(get("/api/support/tickets"), second)["items"][0]["senderPhone"].asText())

            val id = created["id"].asText()
            call(get("$base/$id"), second)
            assertEquals("second", call(post("$base/$id/messages"), second, mapOf("content" to "Same issue"), 201)["senderName"].asText())
            call(get("$base/$id"), foreign, status = 404)
            assertEquals(1, call(get("/api/support/tickets"), second)["items"].size())
            val agencyInbox = call(get("/api/support/tickets"), agency)["items"]
            assertEquals(1, agencyInbox.size())
            assertEquals("Updated sender", agencyInbox[0]["senderName"].asText())
            assertEquals("Updated sender", call(get("$base/$id"), agency)["senderName"].asText())
            assertEquals(listOf("second"), call(get("$base/$id/messages"), agency)["items"].map { it["senderName"].asText() })
            assertEquals(0, call(get("/api/support/tickets"), otherAgency)["items"].size())
            // The hotel has an Agency, so it handles the ticket first whatever its category.
            assertEquals(0, call(get("/api/support/tickets").param("handlingParty", "ADMIN"), admin)["items"].size())
            assertEquals(1, call(get("/api/support/tickets").param("handlingParty", "AGENCY"), admin)["items"].size())
        }

        @Test fun `Agency raises its own ticket to Admin and every active Admin is told in the console`() {
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values " +
                    "('admin-2','Second','admin2@example.test',?,'test-only',now(),now())," +
                    "('admin-off','Off','off@example.test',?,'test-only',now(),now())",
                passwords.passwordHash(password),
                passwords.passwordHash(password),
            )
            jdbc.update("update admins set is_active=false where id='admin-off'")
            val base = "/api/support/agency-tickets"
            call(post(base), agency, mapOf("category" to "USAGE", "content" to "Hotel catalog"), 400)
            call(post(base), owner, mapOf("category" to "BUG", "content" to "Owner"), 403)
            call(post(base), admin, mapOf("category" to "BUG", "content" to "Admin"), 403)
            val ticket = call(post(base), agency, mapOf("category" to "SUGGESTION", "content" to "  Add export  "), 201)
            val id = ticket["id"].asText()
            assertTrue(ticket["accommodationId"].isNull)
            assertEquals(agencyId, ticket["agencyId"].asText())
            assertEquals("AGENCY", ticket["senderType"].asText())
            assertEquals("Agency", ticket["senderName"].asText())
            assertEquals("agency@example.test", ticket["senderEmail"].asText())
            assertTrue(ticket["senderPhone"].isNull)
            jdbc.update("update agency_accounts set phone=? where id=?", "0902345678", agencyAccountId)
            assertEquals("0902345678", call(get("$base/$id"), admin)["senderPhone"].asText())
            assertEquals("ADMIN", ticket["handlingParty"].asText())
            assertEquals("Add export", ticket["content"].asText())
            assertEquals(ticketCode(1), ticket["code"].asText())

            val notifications = call(get("/api/notification/admin/notifications"), admin)["items"]
            assertEquals(1, notifications.size())
            assertEquals("SUPPORT_TICKET_OPENED", notifications[0]["kind"].asText())
            assertEquals(id, notifications[0]["ticketId"].asText())
            assertEquals("Agency", notifications[0]["params"]["agencyName"].asText())
            assertEquals("SUGGESTION", notifications[0]["params"]["category"].asText())
            assertEquals(ticket["code"].asText(), notifications[0]["params"]["ticketCode"].asText())
            assertEquals(
                mapOf("admin" to 1, "admin-2" to 1),
                jdbc
                    .queryForList("select admin_id, count(*) as n from admin_notifications group by admin_id")
                    .associate { it["admin_id"] as String to (it["n"] as Number).toInt() },
            )
            call(get("/api/notification/admin/notifications"), agency, status = 403)
            call(get("/api/notification/admin/notifications/unread-count"), owner, status = 403)
            assertEquals(1, call(get("/api/notification/admin/notifications/unread-count"), admin)["count"].asInt())
            call(post("/api/notification/admin/notifications/${notifications[0]["id"].asText()}/read"), admin)
            assertEquals(0, call(get("/api/notification/admin/notifications/unread-count"), admin)["count"].asInt())
            call(post("/api/notification/admin/notifications/${notifications[0]["id"].asText()}/read"), otherAgency, status = 403)
            val second = signIn("ADMIN", "admin2@example.test")
            assertEquals(1, call(get("/api/notification/admin/notifications").param("unreadOnly", "true"), second)["items"].size())
            assertEquals(1, call(post("/api/notification/admin/notifications/read-all"), second)["updated"].asInt())

            assertEquals(listOf(id), call(get(base), agency)["items"].map { it["id"].asText() })
            assertEquals(0, call(get(base), otherAgency)["items"].size())
            assertEquals(listOf(id), call(get(base), admin)["items"].map { it["id"].asText() })
            call(get(base), owner, status = 403)
            call(get("$base/$id"), otherAgency, status = 404)
            call(get("$base/$id"), owner, status = 404)
            call(get("/api/support/accommodations/$hotel/tickets/$id"), agency, status = 404)
            assertEquals(id, call(get("$base/$id"), admin)["id"].asText())
            // Agency tickets never enter a hotel inbox; Admin sees them with every other ticket it handles.
            assertEquals(0, call(get("/api/support/tickets"), agency)["items"].size())
            assertEquals(
                listOf(id),
                call(get("/api/support/tickets").param("handlingParty", "ADMIN"), admin)["items"].map { it["id"].asText() },
            )
        }

        @Test fun `Admin handles an Agency ticket while the Agency follows it and nobody can transfer it`() {
            val base = "/api/support/agency-tickets"
            val id = call(post(base), agency, mapOf("category" to "SUPPORT", "content" to "Need help"), 201)["id"].asText()
            // Each Agency numbers its own tickets.
            val second = call(post(base), agency, mapOf("category" to "BUG", "content" to "Second"), 201)
            val other = call(post(base), otherAgency, mapOf("category" to "BUG", "content" to "Other"), 201)
            assertEquals(ticketCode(2), second["code"].asText())
            assertEquals(ticketCode(1), other["code"].asText())
            call(post("$base/$id/messages"), agency, mapOf("content" to "More detail"), 201)
            call(post("$base/$id/messages"), otherAgency, mapOf("content" to "Intruder"), 404)
            call(post("$base/$id/messages"), owner, mapOf("content" to "Intruder"), 404)
            call(put("$base/$id/status"), agency, mapOf("status" to "ACCEPTED"), 403)
            assertEquals("ACCEPTED", call(put("$base/$id/status"), admin, mapOf("status" to "ACCEPTED"))["status"].asText())
            val reply = call(post("$base/$id/messages"), admin, mapOf("content" to "On it"), 201)["id"].asText()
            assertEquals(2, call(get("$base/$id/messages"), agency)["items"].size())
            assertEquals("COMPLETED", call(put("$base/$id/status"), admin, mapOf("status" to "COMPLETED"))["status"].asText())
            call(put("/api/support/accommodations/$hotel/tickets/$id/handling-party"), admin, mapOf("handlingParty" to "AGENCY"), 404)

            val path = "$base/$id/attachments"
            val upload = call(multipart(path).file(png()), agency, status = 201)[0]
            call(multipart(path).file(png()), admin, status = 403)
            call(multipart(path).file(png()).param("messageId", reply), admin, status = 201)
            call(multipart(path).file(png()).param("messageId", reply), agency, status = 403)
            assertEquals(1, call(get(path), admin).size())
            val content = "$path/${upload["id"].asText()}/content"
            assertArrayEquals(
                png().bytes,
                mvc
                    .perform(get(content).header("Authorization", "Bearer $admin"))
                    .andReturn()
                    .response.contentAsByteArray,
            )
            call(get(content), otherAgency, status = 404)
            call(get("/api/support/accommodations/$hotel/tickets/$id/attachments"), agency, status = 404)
        }

        @Test fun `concurrent acceptance produces one transition`() {
            val base = "/api/support/accommodations/$hotel/tickets"
            val id = call(post(base), owner, mapOf("category" to "USAGE", "content" to "Help"), 201)["id"].asText()
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val futures =
                    (1..2).map {
                        pool.submit<Int> {
                            start.await()
                            mvc
                                .perform(
                                    put(
                                        "$base/$id/status",
                                    ).header(
                                        "Authorization",
                                        "Bearer $agency",
                                    ).contentType(MediaType.APPLICATION_JSON)
                                        .content("{\"status\":\"ACCEPTED\"}"),
                                ).andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(200, 409), futures.map { it.get(10, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `password changes and deactivation revoke existing sessions`() {
            val page = call(get("/api/agency/organizations").param("size", "1"), admin)
            assertEquals(1, page["items"].size())
            assertTrue(page["hasNext"].asBoolean())
            call(get("/api/agency/organizations"), agency, status = 403)
            call(put("/api/agency/organizations/$agencyId/status"), admin, emptyMap<String, Any>(), 400)
            assertTrue(call(get("/api/agency/organizations/$agencyId"), agency)["active"].asBoolean())
            call(
                put("/api/authentication/password"),
                agency,
                mapOf("currentPassword" to password, "newPassword" to "changed-password-456"),
                204,
            )
            call(get("/api/authentication/me"), agency, status = 401)
            // This context runs on the system clock, so the earlier sign-in code's resend cooldown is aged out directly.
            jdbc.update(
                "update auth_challenges set resend_available_at=created_at where subject_type='AGENCY' and subject_id=?",
                agencyAccountId,
            )
            val fresh = signIn("AGENCY", "agency@example.test", "changed-password-456")
            call(put("/api/agency/organizations/$agencyId/status"), admin, mapOf("active" to false, "transferToAgencyId" to otherAgencyId))
            call(get("/api/authentication/me"), fresh, status = 401)
            call(put("/api/agency/organizations/$agencyId/status"), admin, mapOf("active" to true))
            call(get("/api/authentication/me"), fresh, status = 401)
        }

        private fun png(name: String = "photo.png") =
            org.springframework.mock.web.MockMultipartFile(
                "files",
                name,
                "image/png",
                requireNotNull(
                    javaClass.getResourceAsStream("/task-media/pixel.png"),
                ).use {
                    it.readBytes()
                },
            )

        private fun fileCount() =
            java.nio.file.Files
                .list(supportMediaRoot)
                .use { it.count() }

        @Test fun `internal support notes isolate audiences media and pagination through hotel transfer`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            val base = "/api/support/accommodations/$hotel/tickets"
            val ticket = call(post(base), owner, mapOf("category" to "USAGE", "content" to "Help"), 201)["id"].asText()
            val messages = "$base/$ticket/messages"
            val path = "$base/$ticket/attachments"
            val noticesBefore = jdbc.queryForObject("select count(*) from agency_notifications", Int::class.java)
            val note = call(post(messages), agency, mapOf("content" to "Private agency handover", "internal" to true), 201)
            val adminNote = call(post(messages), admin, mapOf("content" to "Private StayFlow note", "internal" to true), 201)
            assertTrue(note["internal"].asBoolean())
            assertEquals(noticesBefore, jdbc.queryForObject("select count(*) from agency_notifications", Int::class.java))
            call(post(messages), owner, mapOf("content" to "Cannot write internal", "internal" to true), 403)
            call(get(messages).param("internal", "true"), owner, status = 403)
            val staffToken = staff("note-staff", hotel)
            call(get(messages).param("internal", "true"), staffToken, status = 403)
            val public = call(post(messages), agency, mapOf("content" to "Public reply"), 201)
            for (token in listOf(owner, agency, admin, staffToken)) {
                val page = call(get(messages).param("size", "1"), token)
                assertEquals(listOf(public["id"].asText()), page["items"].map { it["id"].asText() })
                assertFalse(page["hasNext"].asBoolean())
            }
            assertEquals(
                listOf(note["id"].asText()),
                call(get(messages).param("internal", "true"), agency)["items"].map { it["id"].asText() },
            )
            assertEquals(
                listOf(adminNote["id"].asText()),
                call(get(messages).param("internal", "true"), admin)["items"].map { it["id"].asText() },
            )
            val colleague = member("note-colleague", administrator = true)
            assertEquals(1, call(get(messages).param("internal", "true"), colleague)["items"].size())
            val uploaded = call(multipart(path).file(png()).param("messageId", note["id"].asText()), agency, status = 201)[0]
            val content = "$path/${uploaded["id"].asText()}/content"
            val response = mvc.perform(get(content).header("Authorization", "Bearer $colleague")).andReturn().response
            assertEquals(200, response.status)
            assertArrayEquals(png().bytes, response.contentAsByteArray)
            call(multipart(path).file(png()).param("messageId", note["id"].asText()), colleague, status = 403)
            for (token in listOf(owner, admin, staffToken, otherAgency)) {
                call(get(path).param("messageId", note["id"].asText()), token, status = 404)
                call(get(content), token, status = 404)
            }
            assertEquals(0, call(get(path), owner).size())
            // A note remains editable/uploadable by its author after the public handling party changes.
            call(put("$base/$ticket/handling-party"), agency, mapOf("handlingParty" to "ADMIN"))
            call(multipart(path).file(png()).param("messageId", note["id"].asText()), agency, status = 201)
            jdbc.update("update accommodations set agency_id=? where id=?", otherAgencyId, hotel)
            call(get(messages).param("internal", "true"), agency, status = 404)
            assertEquals(0, call(get(messages).param("internal", "true"), otherAgency)["items"].size())
            call(get(path).param("messageId", note["id"].asText()), otherAgency, status = 404)
            call(get(content), otherAgency, status = 404)
            assertEquals(public["id"].asText(), call(get(messages), otherAgency)["items"][0]["id"].asText())
        }

        @Test fun `internal notes on Agency own tickets require explicit permissions and remain separate from Admin notes`() {
            val base = "/api/support/agency-tickets"
            val ticket = call(post(base), agency, mapOf("category" to "SUPPORT", "content" to "Agency help"), 201)["id"].asText()
            val messages = "$base/$ticket/messages"
            call(post(messages), agency, mapOf("content" to "Internal agency context", "internal" to true), 201)
            call(post(messages), admin, mapOf("content" to "Internal admin context", "internal" to true), 201)
            assertEquals(0, call(get(messages), agency)["items"].size())
            assertEquals(0, call(get(messages), admin)["items"].size())
            val grants = call(get(accessPath()), admin)
            call(
                post(accessPath() + "/permissions/revoke"),
                admin,
                mapOf("permissionCodes" to listOf("admin.ticket.reply"), "expectedRevision" to grants["revision"].asLong()),
            )
            call(post(messages), agency, mapOf("content" to "No note write", "internal" to true), 403)
            assertEquals(1, call(get(messages).param("internal", "true"), agency)["items"].size())
            val current = call(get(accessPath()), admin)
            call(
                post(accessPath() + "/permissions/revoke"),
                admin,
                mapOf("permissionCodes" to listOf("admin.ticket.read"), "expectedRevision" to current["revision"].asLong()),
            )
            call(get(messages).param("internal", "true"), agency, status = 403)
            // An Agency can still follow its own external support request without platform ticket grants.
            call(post(messages), agency, mapOf("content" to "External follow-up"), 201)
        }

        @Test fun `support attachment upload is scoped to its author and downloads follow hotel access`() {
            val base = "/api/support/accommodations/$hotel/tickets"
            val ticket = call(post(base), owner, mapOf("category" to "USAGE", "content" to "Screenshot"), 201)["id"].asText()
            val path = "$base/$ticket/attachments"
            val upload = call(multipart(path).file(png("../../photo.png")), owner, status = 201)[0]
            assertEquals("photo.png", upload["originalFilename"].asText())
            assertFalse(upload.has("storageKey"))
            assertEquals(1, call(get(path), agency).size())
            val content = "$path/${upload["id"].asText()}/content"
            val downloaded = mvc.perform(get(content).header("Authorization", "Bearer $agency")).andReturn().response
            assertEquals(200, downloaded.status)
            assertEquals("image/png", downloaded.contentType)
            assertEquals("nosniff", downloaded.getHeader("X-Content-Type-Options"))
            assertTrue(downloaded.getHeader("Content-Disposition")!!.startsWith("inline"))
            assertArrayEquals(png().bytes, downloaded.contentAsByteArray)
            call(get(content), otherAgency, status = 404)
            call(multipart(path).file(png()), agency, status = 403)
            val msg = call(post("$base/$ticket/messages"), agency, mapOf("content" to "Agency reply"), 201)["id"].asText()
            call(multipart(path).file(png()).param("messageId", msg), owner, status = 403)
            call(multipart(path).file(png()).param("messageId", msg), agency, status = 201)
            call(put("$base/$ticket/handling-party"), agency, mapOf("handlingParty" to "ADMIN"))
            call(multipart(path).file(png()).param("messageId", msg), agency, status = 403)
            assertEquals(1, call(get(path).param("messageId", msg), admin).size())
            val otherTicket = call(post(base), owner, mapOf("category" to "BUG", "content" to "Other"), 201)["id"].asText()
            call(multipart("$base/$otherTicket/attachments").file(png()).param("messageId", msg), agency, status = 404)
            call(get("$base/$otherTicket/attachments/${upload["id"].asText()}/content"), owner, status = 404)
            jdbc.update("update accommodations set agency_id=? where id=?", otherAgencyId, hotel)
            call(get(content), agency, status = 404)
            assertEquals(1, call(get(path), otherAgency).size())
        }

        @Test fun `support uploads enforce count and content and rollback earlier files in a failed batch`() {
            val base = "/api/support/accommodations/$hotel/tickets"
            val ticket = call(post(base), owner, mapOf("category" to "BUG", "content" to "Upload limits"), 201)["id"].asText()
            val path = "$base/$ticket/attachments"
            val before = fileCount()
            val invalid =
                org.springframework.mock.web
                    .MockMultipartFile("files", "bad.png", "image/png", "not an image".toByteArray())
            call(multipart(path).file(png()).file(invalid), owner, status = 400)
            assertEquals(before, fileCount())
            assertEquals(0, call(get(path), owner).size())
            val batch = multipart(path)
            repeat(5) { batch.file(png("image-$it.png")) }
            assertEquals(5, call(batch, owner, status = 201).size())
            call(multipart(path).file(png()), owner, status = 400)
            assertEquals(before + 5, fileCount())
            val message = call(post("$base/$ticket/messages"), owner, mapOf("content" to "PDF"), 201)["id"].asText()
            val pdf =
                org.springframework.mock.web.MockMultipartFile(
                    "files",
                    "instructions.pdf",
                    "application/pdf",
                    "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n".toByteArray(),
                )
            val result = call(multipart(path).file(pdf).param("messageId", message), owner, status = 201)[0]
            val download =
                mvc
                    .perform(
                        get("$path/${result["id"].asText()}/content").header("Authorization", "Bearer $owner"),
                    ).andReturn()
                    .response
            assertEquals(200, download.status)
            assertTrue(download.getHeader("Content-Disposition")!!.startsWith("attachment"))
        }

        @Test fun `concurrent support uploads cannot exceed five attachments`() {
            val base = "/api/support/accommodations/$hotel/tickets"
            val ticket = call(post(base), owner, mapOf("category" to "BUG", "content" to "Concurrent upload"), 201)["id"].asText()
            val path = "$base/$ticket/attachments"
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val jobs =
                    (1..2).map {
                        pool.submit<Int> {
                            start.await()
                            val request = multipart(path)
                            repeat(3) { request.file(png()) }
                            mvc
                                .perform(request.header("Authorization", "Bearer $owner"))
                                .andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(201, 400), jobs.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                assertEquals(3, call(get(path), owner).size())
            } finally {
                pool.shutdownNow()
            }
        }

        private val accessBase = "/api/authorization/admin"

        private fun accessPath(id: String = agencyAccountId) = "$accessBase/accounts/agency:$id"

        private val agencyInbox = "/api/notification/agency/notifications"

        /** Produce the persisted notice through the real hotel Support flow, never by inserting a synthetic notice. */
        private fun hotelSupportNotice(content: String): JsonNode {
            val ticket =
                call(
                    post("/api/support/accommodations/$hotel/tickets"),
                    owner,
                    mapOf("category" to "USAGE", "content" to content),
                    201,
                )["id"].asText()
            return call(get(agencyInbox), agency)["items"].single {
                it["targetId"].asText() == ticket && it["kind"].asText() == "SUPPORT_TICKET_OPENED"
            }
        }

        /** An Admin reply on the Agency's own ticket has no hotel or platform-read permission prerequisite. */
        private fun ownAgencyReplyNotice(content: String): JsonNode {
            val base = "/api/support/agency-tickets"
            val ticket = call(post(base), agency, mapOf("category" to "SUPPORT", "content" to "Agency request"), 201)["id"].asText()
            call(post("$base/$ticket/messages"), admin, mapOf("content" to content), 201)
            return call(get(agencyInbox), agency)["items"].single {
                it["targetId"].asText() == ticket && it["kind"].asText() == "SUPPORT_TICKET_REPLIED"
            }
        }

        private fun noticeRemainsUnread(id: String) =
            jdbc.queryForObject("select read_at is null from agency_notifications where id=?", Boolean::class.java, id)

        @Test fun `reactivated former Agency cannot expose or mark historical hotel notices after client transfer`() {
            val hidden = hotelSupportNotice("Private hotel preview before transfer")
            val own = ownAgencyReplyNotice("Admin reply belonging to the sending Agency")
            val hiddenId = hidden["id"].asText()
            val ownId = own["id"].asText()
            assertEquals(2, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            assertEquals(hotel, hidden["accommodationId"].asText())
            assertTrue(own["accommodationId"].isNull)

            val statusPath = "/api/agency/organizations/$agencyId/status"
            call(put(statusPath), admin, mapOf("active" to false, "transferToAgencyId" to otherAgencyId))
            call(put(statusPath), admin, mapOf("active" to true))
            // Reactivation must not make the test pass merely because the old authentication session was revoked.
            jdbc.update(
                "update auth_challenges set resend_available_at=created_at where subject_type='AGENCY' and subject_id=?",
                agencyAccountId,
            )
            agency = signIn("AGENCY", "agency@example.test")
            assertEquals(agencyAccountId, call(get("/api/authentication/me"), agency)["id"].asText())
            call(get("/api/support/accommodations/$hotel/tickets/${hidden["targetId"].asText()}"), agency, status = 404)
            call(get("/api/support/agency-tickets/${own["targetId"].asText()}"), agency)

            val page = call(get(agencyInbox), agency)
            assertEquals(listOf(ownId), page["items"].map { it["id"].asText() })
            assertTrue(page["nextCursor"].isNull)
            assertFalse(page.toString().contains("Private hotel preview before transfer"))
            assertEquals(listOf(ownId), call(get(agencyInbox).param("unreadOnly", "true"), agency)["items"].map { it["id"].asText() })
            assertEquals(1, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            call(post("$agencyInbox/$hiddenId/read"), agency, status = 404)
            // The new hotel's Agency still cannot mutate notification rows addressed to its predecessor.
            call(post("$agencyInbox/$hiddenId/read"), otherAgency, status = 404)
            call(post("$agencyInbox/$ownId/read"), otherAgency, status = 404)
            assertEquals(true, noticeRemainsUnread(hiddenId))
            assertEquals(true, noticeRemainsUnread(ownId))
            assertEquals(1, call(post("$agencyInbox/read-all"), agency)["updated"].asInt())
            assertEquals(true, noticeRemainsUnread(hiddenId))
            assertEquals(false, noticeRemainsUnread(ownId))
            assertEquals(0, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            assertEquals(0, call(get(agencyInbox).param("unreadOnly", "true"), agency)["items"].size())
        }

        @Test fun `revoked hotel ticket read hides previews but preserves own Agency replies and their read state`() {
            val hidden = hotelSupportNotice("Private hotel preview before revocation")
            val hiddenId = hidden["id"].asText()
            call(
                post(accessPath() + "/permissions/revoke"),
                admin,
                mapOf("expectedRevision" to 0, "permissionCodes" to listOf("admin.ticket.read")),
            )
            call(get("/api/authentication/me"), agency)
            call(get("/api/support/tickets"), agency, status = 403)
            // This notice is generated after revocation: own tickets also remain eligible at enqueue time.
            val own = ownAgencyReplyNotice("Admin reply after hotel read was revoked")
            val ownId = own["id"].asText()
            call(get("/api/support/agency-tickets/${own["targetId"].asText()}"), agency)
            val page = call(get(agencyInbox), agency)
            assertEquals(listOf(ownId), page["items"].map { it["id"].asText() })
            assertTrue(page["nextCursor"].isNull)
            assertFalse(page.toString().contains("Private hotel preview before revocation"))
            assertEquals(1, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            call(post("$agencyInbox/$hiddenId/read"), agency, status = 404)
            call(post("$agencyInbox/$ownId/read"), otherAgency, status = 404)
            assertEquals(1, call(post("$agencyInbox/read-all"), agency)["updated"].asInt())
            assertEquals(true, noticeRemainsUnread(hiddenId))
            assertEquals(false, noticeRemainsUnread(ownId))
            call(post("$agencyInbox/$ownId/read"), agency)
            assertEquals(0, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            assertEquals(0, call(get(agencyInbox).param("unreadOnly", "true"), agency)["items"].size())

            // Visibility follows the current grant, rather than rewriting or deleting historical notices.
            call(
                post(accessPath() + "/permissions/grant"),
                admin,
                mapOf("expectedRevision" to 1, "permissionCodes" to listOf("admin.ticket.read")),
            )
            assertEquals(setOf(hiddenId, ownId), call(get(agencyInbox), agency)["items"].map { it["id"].asText() }.toSet())
            assertEquals(listOf(hiddenId), call(get(agencyInbox).param("unreadOnly", "true"), agency)["items"].map { it["id"].asText() })
            assertEquals(1, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            call(post("$agencyInbox/$hiddenId/read"), agency)
            assertEquals(0, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
        }

        @Test fun `Agency cursor pagination filters hidden newest and interspersed hotel notices before limiting rows`() {
            val older = ownAgencyReplyNotice("Older own Agency reply")
            val hiddenMiddle = hotelSupportNotice("Hidden middle hotel preview")
            val newer = ownAgencyReplyNotice("Newer own Agency reply")
            val hiddenLatest = hotelSupportNotice("Hidden latest hotel preview")
            val notices = listOf(older, hiddenMiddle, newer, hiddenLatest)
            val start =
                java.time.Instant
                    .now()
                    .minusSeconds(120)
            // Only fixture timestamps change; every notification was emitted by its actual Support command.
            notices.forEachIndexed { index, notice ->
                jdbc.update(
                    "update agency_notifications set created_at=? where id=?",
                    java.sql.Timestamp.from(start.plusSeconds(index.toLong())),
                    notice["id"].asText(),
                )
            }
            val before = call(get(agencyInbox).param("limit", "1"), agency)
            assertEquals(hiddenLatest["id"].asText(), before["items"][0]["id"].asText())
            val formerCursor = before["nextCursor"].asText()
            assertFalse(before["nextCursor"].isNull)
            // The same source-backed assignment fixture is used by existing Support reassignment tests.
            jdbc.update("update accommodations set agency_id=? where id=?", otherAgencyId, hotel)

            val first = call(get(agencyInbox).param("limit", "1"), agency)
            assertEquals(listOf(newer["id"].asText()), first["items"].map { it["id"].asText() })
            assertFalse(first["nextCursor"].isNull)
            assertFalse(first.toString().contains("Hidden latest hotel preview"))
            val fromFormerCursor = call(get(agencyInbox).param("limit", "1").param("cursor", formerCursor), agency)
            assertEquals(listOf(newer["id"].asText()), fromFormerCursor["items"].map { it["id"].asText() })
            val last = call(get(agencyInbox).param("limit", "1").param("cursor", first["nextCursor"].asText()), agency)
            assertEquals(listOf(older["id"].asText()), last["items"].map { it["id"].asText() })
            assertTrue(last["nextCursor"].isNull, "Hidden rows do not advertise another visible page")
            assertFalse(last.toString().contains("Hidden middle hotel preview"))
            assertEquals(2, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            call(post("$agencyInbox/${hiddenMiddle["id"].asText()}/read"), agency, status = 404)
            call(post("$agencyInbox/${hiddenLatest["id"].asText()}/read"), agency, status = 404)
            assertEquals(2, call(post("$agencyInbox/read-all"), agency)["updated"].asInt())
            assertEquals(true, noticeRemainsUnread(hiddenMiddle["id"].asText()))
            assertEquals(true, noticeRemainsUnread(hiddenLatest["id"].asText()))
            assertEquals(0, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            assertEquals(0, call(get(agencyInbox), otherAgency)["items"].size())
        }

        @Test fun `Admin suspends exactly one hotel with bound OTP and resumes without changing Owner status`() {
            val base = "/api/property/accommodations/$hotel"
            val other =
                call(
                    post("/api/property/accommodations"),
                    otherAgency,
                    customer("OTHER", "other-owner@example.test"),
                    201,
                )["id"].asText()
            call(post("$base/suspend/challenge"), otherAgency, status = 404)
            call(post("$base/suspend/challenge"), status = 401)
            val challenge = call(post("$base/suspend/challenge"), admin)["challengeId"].asText()
            val code = mail.code("admin@example.test")
            val proof = mapOf("challengeId" to challenge, "code" to code)
            call(post("$base/suspend"), agency, proof, 401)
            call(post("$base/suspend"), admin, proof + ("code" to if (code == "000000") "111111" else "000000"), 401)
            assertEquals("active", call(get(base), admin)["status"].asText())
            assertEquals("suspended", call(post("$base/suspend"), admin, proof)["status"].asText())
            call(post("$base/suspend"), admin, proof, 401)
            assertEquals("active", call(get("/api/property/accommodations/$other"), admin)["status"].asText())
            val otherBase = "/api/property/accommodations/$other"
            val otherChallenge = call(post("$otherBase/suspend/challenge"), admin)["challengeId"].asText()
            val otherProof = mapOf("challengeId" to otherChallenge, "code" to mail.code("admin@example.test"))
            assertEquals("suspended", call(post("$otherBase/suspend"), admin, otherProof)["status"].asText())
            assertEquals("active", call(post("$otherBase/resume"), admin)["status"].asText())
            call(get("/api/authentication/me"), owner)
            assertEquals(
                true,
                jdbc.queryForObject(
                    "select is_active from accommodation_owner where id=(select owner_id from accommodations where id=?)",
                    Boolean::class.java,
                    hotel,
                ),
            )
            call(put(base), admin, mapOf("name" to "Forbidden", "code" to "HOTEL", "type" to "hotel"), 403)
            assertEquals("active", call(post("$base/resume"), admin)["status"].asText())
            call(post("$base/resume"), admin, status = 409)
        }

        @Test fun `Admin reads all clients but cannot mutate tenant and tenant actors cannot use platform authorization`() {
            call(get("/api/property/accommodations/$hotel"), admin)
            assertEquals(1, call(get("/api/property/accommodations"), admin)["items"].size())
            call(put("/api/property/accommodations/$hotel"), admin, mapOf("name" to "Forbidden", "code" to "HOTEL", "type" to "hotel"), 403)
            call(get("/api/property/accommodations/$hotel/rooms"), admin, status = 403)
            call(get("$accessBase/me"), owner, status = 403)
            assertEquals(1, call(get("$accessBase/accounts"), agency)["items"].size())
            val mine = call(get("$accessBase/me"), admin)
            assertEquals("ADMIN", mine["type"].asText())
            // Both account types carry the personal name; an Agency team is no longer one shared identity.
            assertEquals("Admin", mine["name"].asText())
            val listed = call(get("$accessBase/accounts"), admin)["items"]
            assertEquals("Admin", listed.single { it["accountId"].asText() == "admin:admin" }["name"].asText())
            assertEquals("Agency", call(get(accessPath()), admin)["name"].asText())
            assertEquals(call(get("$accessBase/permissions"), admin).size(), mine["permissionCodes"].size())
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from admin_account_permissions where account_id='admin:admin'", Int::class.java),
            )
        }

        @Test fun `direct revocation immediately denies existing Agency sessions and history is immutable`() {
            val before = call(get(accessPath()), admin)
            call(
                post(accessPath() + "/permissions/revoke"),
                admin,
                mapOf(
                    "expectedRevision" to 0,
                    "permissionCodes" to listOf("admin.client.read", "admin.ticket.read"),
                ),
            )
            call(get("/api/property/accommodations"), agency, status = 403)
            call(get("/api/support/tickets"), agency, status = 403)
            // Raising and following its own ticket to Admin needs no platform permission.
            call(post("/api/support/agency-tickets"), agency, mapOf("category" to "BUG", "content" to "Still allowed"), 201)
            assertEquals(1, call(get("/api/support/agency-tickets"), agency)["items"].size())
            call(get("/api/authentication/me"), agency)
            call(
                post(accessPath() + "/permissions/grant"),
                admin,
                mapOf("expectedRevision" to 0, "permissionCodes" to listOf("admin.client.read")),
                409,
            )
            val history = call(get(accessPath() + "/changes"), admin)["items"]
            assertEquals(1, history.size())
            assertEquals(before["permissionCodes"].map { it.asText() }.toSet(), history[0]["before"].map { it.asText() }.toSet())
            assertThrows(org.springframework.dao.DataAccessException::class.java) { jdbc.update("delete from admin_access_changes") }
            call(
                post(accessPath() + "/permissions/grant"),
                admin,
                mapOf("expectedRevision" to 1, "permissionCodes" to listOf("admin.client.read")),
            )
            call(get("/api/property/accommodations"), agency)
        }

        @Test fun `Agency cannot grant across organizations and template is copied once`() {
            call(
                post(accessPath() + "/permissions/grant"),
                admin,
                mapOf(
                    "expectedRevision" to 0,
                    "permissionCodes" to listOf("admin.access.update"),
                ),
            )
            call(
                post(accessPath(otherAgencyAccountId) + "/permissions/grant"),
                agency,
                mapOf(
                    "expectedRevision" to 0,
                    "permissionCodes" to listOf("admin.template.update"),
                ),
                403,
            )
            val template = mapOf("name" to "Support only", "permissionCodes" to listOf("admin.ticket.read"), "active" to true)
            call(put("$accessBase/templates/CUSTOM_SUPPORT"), admin, template)
            call(post(accessPath() + "/template"), admin, mapOf("expectedRevision" to 1, "templateCode" to "CUSTOM_SUPPORT"))
            assertEquals(listOf("admin.ticket.read"), call(get(accessPath()), admin)["permissionCodes"].map { it.asText() })
            call(
                put("$accessBase/templates/CUSTOM_SUPPORT"),
                admin,
                template + mapOf("expectedRevision" to 0, "permissionCodes" to listOf("admin.client.read")),
            )
            assertEquals(listOf("admin.ticket.read"), call(get(accessPath()), admin)["permissionCodes"].map { it.asText() })
            call(put("$accessBase/templates/CUSTOM_SUPPORT"), admin, template + mapOf("expectedRevision" to 0), 409)
            call(put(accessPath() + "/permissions"), admin, mapOf("expectedRevision" to 2, "permissionCodes" to emptyList<String>()))
            assertEquals(0, call(get(accessPath()), admin)["permissionCodes"].size())
        }

        @Test fun `disable requires one active recipient and transfers all hotels and ticket access atomically`() {
            val ownerId = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, hotel)!!
            call(
                post("/api/property/accommodations"),
                agency,
                mapOf("accommodation" to mapOf("name" to "Second", "code" to "SECOND", "type" to "villa"), "ownerId" to ownerId),
                201,
            )
            val staffToken = staff("transfer-staff", hotel)
            val base = "/api/support/accommodations/$hotel/tickets"
            val agencyTicket = call(post(base), owner, mapOf("category" to "USAGE", "content" to "Agency help"), 201)["id"].asText()
            val adminTicket = call(post(base), owner, mapOf("category" to "BUG", "content" to "Bug"), 201)["id"].asText()
            call(put("$base/$adminTicket/handling-party"), agency, mapOf("handlingParty" to "ADMIN"))
            call(post("$base/$agencyTicket/messages"), agency, mapOf("content" to "History"), 201)
            val statusPath = "/api/agency/organizations/$agencyId/status"
            call(put(statusPath), admin, mapOf("active" to false), 409)
            call(put(statusPath), admin, mapOf("active" to false, "transferToAgencyId" to agencyId), 400)
            call(get("/api/authentication/me"), agency)
            call(put(statusPath), admin, mapOf("active" to false, "transferToAgencyId" to otherAgencyId))
            assertEquals(0, jdbc.queryForObject("select count(*) from accommodations where agency_id=?", Int::class.java, agencyId))
            assertEquals(2, call(get("/api/property/accommodations"), otherAgency)["items"].size())
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from agency_client_assignments where organization_id=? and ends_at is null",
                    Int::class.java,
                    agencyId,
                ),
            )
            call(get("/api/authentication/me"), agency, status = 401)
            call(get("/api/authentication/me"), owner)
            call(get("/api/authentication/me"), staffToken)
            assertEquals("ADMIN", call(get("$base/$adminTicket"), otherAgency)["handlingParty"].asText())
            assertEquals(1, call(get("$base/$agencyTicket/messages"), otherAgency)["items"].size())
            call(post("$base/$agencyTicket/messages"), otherAgency, mapOf("content" to "New handler"), 201)
        }

        @Test fun `organization contact changes never rename personal authors or credentials`() {
            val path = "/api/agency/organizations/$agencyId"
            call(put(path), agency, mapOf("name" to "Denied", "email" to "denied@example.test"), 403)
            val updated =
                call(
                    put(path),
                    admin,
                    mapOf(
                        "name" to "Company Contact",
                        "email" to "company@example.test",
                        "phone" to "0902000000",
                    ),
                )
            assertEquals("company@example.test", updated["email"].asText())
            val me = call(get("/api/authentication/me"), agency)
            assertEquals(agencyAccountId, me["id"].asText())
            assertEquals("Agency", me["name"].asText())
            assertEquals(
                "agency@example.test",
                jdbc.queryForObject("select email from agency_accounts where id=?", String::class.java, agencyAccountId),
            )
            val memberToken = member("roster-care")
            val roster = call(get("$path/members"), admin)
            assertEquals(setOf(agencyAccountId, "roster-care"), roster.map { it["accountId"].asText() }.toSet())
            call(get("$path/members"), memberToken, status = 403)
            call(get("$path/members"), otherAgency, status = 403)
            call(get("$path/members"), owner, status = 403)
        }

        @Test fun `disabling former organization leaves founder active in their new organization`() {
            val successor = member("successor", administrator = true)
            val assignment =
                call(get("/api/agency/workspace/assignments").param("kind", "ACCOMMODATION").param("targetId", hotel), agency).single {
                    it["responsibility"].asText() == "CONSULTING"
                }
            call(
                put("/api/agency/workspace/assignments"),
                agency,
                mapOf(
                    "kind" to "ACCOMMODATION",
                    "targetId" to hotel,
                    "responsibility" to "CONSULTING",
                    "membershipId" to "membership-successor",
                    "expectedAssignmentId" to assignment["id"].asText(),
                ),
            )
            val foundingMembership = call(get("/api/agency/workspace"), agency)["currentMembershipId"].asText()
            call(post("/api/agency/workspace/members/$foundingMembership/end"), successor, status = 204)
            jdbc.update(
                "insert into agency_memberships(id,organization_id,account_id,is_administrator,joined_at,role_code) values ('founder-new-organization',?,?,false,now(),'CUSTOMER_CARE')",
                otherAgencyId,
                agencyAccountId,
            )
            jdbc.update(
                "update auth_challenges set resend_available_at=created_at where subject_type='AGENCY' and subject_id=?",
                agencyAccountId,
            )
            val movedFounder = signIn("AGENCY", "agency@example.test")
            call(put("/api/agency/organizations/$agencyId/status"), admin, mapOf("active" to false, "transferToAgencyId" to otherAgencyId))
            assertEquals(agencyAccountId, call(get("/api/authentication/me"), movedFounder)["id"].asText())
            assertEquals(otherAgencyId, call(get("/api/agency/workspace"), movedFounder)["organizationId"].asText())
            assertTrue(
                jdbc.queryForObject("select is_active from agency_accounts where id=?", Boolean::class.java, agencyAccountId) == true,
            )
            call(get("/api/authentication/me"), successor, status = 401)
        }

        @Test fun `organization notices fan out to members but never survive a membership transfer`() {
            val originalToken = member("moving-care")
            val own = ownAgencyReplyNotice("Private internal reply")
            val oldNotice = call(get(agencyInbox), originalToken)["items"].single { it["targetId"] == own["targetId"] }
            assertEquals(1, call(get("$agencyInbox/unread-count"), originalToken)["count"].asInt())
            // Remove through the real membership lifecycle, then model a new accepted membership in the other Agency.
            call(post("/api/agency/workspace/members/membership-moving-care/end"), agency, status = 204)
            jdbc.update(
                "insert into agency_memberships(id,organization_id,account_id,is_administrator,joined_at,role_code) values ('new-moving-membership',?,'moving-care',false,now(),'CUSTOMER_CARE')",
                otherAgencyId,
            )
            jdbc.update(
                "update auth_challenges set resend_available_at=created_at where subject_type='AGENCY' and subject_id='moving-care'",
            )
            val currentToken = signIn("AGENCY", "moving-care@example.test")
            assertEquals(0, call(get(agencyInbox), currentToken)["items"].size())
            assertEquals(0, call(get("$agencyInbox/unread-count"), currentToken)["count"].asInt())
            call(post("$agencyInbox/${oldNotice["id"].asText()}/read"), currentToken, status = 404)
            assertEquals(0, call(post("$agencyInbox/read-all"), currentToken)["updated"].asInt())
            assertTrue(noticeRemainsUnread(oldNotice["id"].asText()) == true)
            call(get("/api/support/agency-tickets/${own["targetId"].asText()}"), currentToken, status = 404)
        }

        private fun credentialHash(agencyAccountId: String) =
            jdbc.queryForObject(
                "select i.password_hash from auth_login_identities i " +
                    "join auth_agency_credentials c on c.login_identity_id=i.id where c.agency_account_id=?",
                String::class.java,
                agencyAccountId,
            )

        private fun member(
            id: String,
            administrator: Boolean = false,
            role: String = if (administrator) "ADMINISTRATOR" else "CUSTOMER_CARE",
        ): String {
            jdbc.update(
                "insert into agency_accounts(id,name,email,is_active,created_at,updated_at) values (?,?,?,true,now(),now())",
                id,
                "Member",
                "$id@example.test",
            )
            jdbc.update(
                "insert into auth_agency_credentials(agency_account_id,login_identity_id,created_at,updated_at) values (?,?,now(),now())",
                id,
                LoginIdentityFixture.forEmail(jdbc, "$id@example.test", passwords.passwordHash(password)),
            )
            jdbc.update(
                "insert into agency_memberships(id,organization_id,account_id,is_administrator,joined_at,role_code) values (?,?,?,?,now(),?)",
                "membership-$id",
                agencyId,
                id,
                administrator,
                role,
            )
            return signIn("AGENCY", "$id@example.test")
        }

        @Test fun `team member sees assigned hotels only and authors messages with personal identity`() {
            val token = member("consultant")
            assertEquals(0, call(get("/api/property/accommodations"), token)["items"].size())
            call(get("/api/property/accommodations/$hotel"), token, status = 404)
            jdbc.update(
                """insert into agency_client_assignments(id,organization_id,membership_id,accommodation_id,responsibility,assigned_by_membership_id,starts_at)
                values ('assignment',?,'membership-consultant',?,'CUSTOMER_CARE',(select id from agency_memberships where account_id=? and ended_at is null),now())""",
                agencyId,
                hotel,
                agencyAccountId,
            )
            assertEquals(1, call(get("/api/property/accommodations"), token)["items"].size())
            val ticket =
                call(
                    post("/api/support/agency-tickets"),
                    token,
                    mapOf("category" to "BUG", "content" to "Member asks for help"),
                    201,
                )["id"].asText()
            assertEquals(agencyId, jdbc.queryForObject("select agency_id from support_tickets where id=?", String::class.java, ticket))
            assertEquals("consultant", jdbc.queryForObject("select sender_id from support_tickets where id=?", String::class.java, ticket))
            call(get("/api/support/agency-tickets/$ticket"), agency)
            call(get("/api/support/agency-tickets/$ticket"), otherAgency, status = 404)
            call(
                put("/api/agency/workspace/members/membership-consultant/role"),
                token,
                mapOf(
                    "role" to "ADMINISTRATOR",
                    "expectedRole" to "CUSTOMER_CARE",
                ),
                403,
            )
            jdbc.update("update agency_client_assignments set ends_at=now() where id='assignment'")
            call(get("/api/property/accommodations/$hotel"), token, status = 404)
        }

        @Test fun `last administrator is protected and removal requires customer handover`() {
            val root =
                jdbc.queryForObject(
                    "select id from agency_memberships where account_id=? and ended_at is null",
                    String::class.java,
                    agencyAccountId,
                )!!
            call(
                put("/api/agency/workspace/members/$root/role"),
                agency,
                mapOf("role" to "CUSTOMER_CARE", "expectedRole" to "ADMINISTRATOR"),
                409,
            )
            val token = member("removable")
            jdbc.update(
                """insert into agency_client_assignments(id,organization_id,membership_id,accommodation_id,responsibility,assigned_by_membership_id,starts_at)
                values ('handover',?,'membership-removable',?,'CUSTOMER_CARE',?,now())""",
                agencyId,
                hotel,
                root,
            )
            call(post("/api/agency/workspace/members/membership-removable/end"), agency, status = 409)
            jdbc.update("update agency_client_assignments set ends_at=now() where id='handover'")
            call(post("/api/agency/workspace/members/membership-removable/end"), agency, status = 204)
            call(get("/api/agency/workspace"), token, status = 401)
        }

        @Test fun `role presets are editable and survive role changes and renewed sessions`() {
            var token = member("editable")
            val initial = call(get("$accessBase/me"), token)
            assertTrue(initial["permissionCodes"].any { it.asText() == "admin.ticket.reply" })
            assertFalse(initial["permissionCodes"].any { it.asText() == "admin.client.create" })
            call(
                put(accessPath("editable") + "/permissions"),
                agency,
                mapOf(
                    "expectedRevision" to initial["revision"].asLong(),
                    "permissionCodes" to listOf("admin.client.read", "admin.trial.claim"),
                ),
            )
            val customized = call(get("$accessBase/me"), token)["permissionCodes"]
            assertEquals(setOf("admin.client.read", "admin.trial.claim"), customized.map { it.asText() }.toSet())
            call(
                put("/api/agency/workspace/members/membership-editable/role"),
                agency,
                mapOf("role" to "CONSULTANT", "expectedRole" to "CUSTOMER_CARE"),
                204,
            )
            call(get("/api/agency/workspace"), token, status = 401)
            jdbc.update("update auth_challenges set resend_available_at=created_at where subject_type='AGENCY' and subject_id='editable'")
            token = signIn("AGENCY", "editable@example.test")
            assertEquals(customized, call(get("$accessBase/me"), token)["permissionCodes"])
            assertEquals(
                "CONSULTANT",
                call(get("/api/agency/workspace"), token)["members"]
                    .single {
                        it["accountId"].asText() == "editable"
                    }["role"]
                    .asText(),
            )
            call(
                put("/api/agency/workspace/members/membership-editable/role"),
                agency,
                mapOf("role" to "ADMINISTRATOR", "expectedRole" to "CUSTOMER_CARE"),
                409,
            )
            assertEquals(customized, call(get("$accessBase/me"), token)["permissionCodes"])
        }

        @Test fun `Agency administrator edits only own members and cannot delegate unavailable capabilities`() {
            val token = member("scoped-grants")
            val initial = call(get("$accessBase/me"), token)
            val path = accessPath("scoped-grants")
            val body = mapOf("expectedRevision" to initial["revision"].asLong(), "permissionCodes" to listOf("admin.client.create"))
            call(post("$path/permissions/grant"), otherAgency, body, 403)
            call(post("$path/permissions/grant"), token, body, 403)
            call(post("$path/permissions/grant"), agency, body + mapOf("permissionCodes" to listOf("admin.agency.update")), 403)
            val changed = call(post("$path/permissions/grant"), agency, body)
            assertTrue(changed["permissionCodes"].any { it.asText() == "admin.client.create" })
            call(post("$path/permissions/revoke"), agency, body, 409)
            call(post("$path/permissions/revoke"), agency, body + mapOf("expectedRevision" to changed["revision"].asLong()))
            assertFalse(call(get("$accessBase/me"), token)["permissionCodes"].any { it.asText() == "admin.client.create" })
            val history = call(get("$path/changes"), agency)["items"]
            assertEquals(2, history.size())
            call(get("$path/changes"), otherAgency, status = 403)
            call(get(path), otherAgency, status = 403)
        }

        @Test fun `trial pool and retained notices follow current ownership and individual assignment`() {
            val consultant = member("pool-consultant", role = "CONSULTANT")
            val colleague = member("pool-colleague", role = "CONSULTANT")
            val base = "/api/support/trial-requests"
            openProspect("pool-prospect")
            assertEquals(listOf("pool-prospect"), call(get(base), consultant)["items"].map { it["id"].asText() })
            call(post("$base/pool-prospect/claim"), agency)
            assertTrue(call(get(base), consultant)["items"].isEmpty)
            call(put("$base/pool-prospect/release"), admin)
            val notice = call(get(agencyInbox), consultant)["items"].single { it["targetId"].asText() == "pool-prospect" }
            assertEquals(1, call(get("$agencyInbox/unread-count"), consultant)["count"].asInt())
            call(post("$base/pool-prospect/claim"), otherAgency)
            for (token in listOf(agency, consultant, colleague)) {
                assertTrue(call(get(agencyInbox).param("limit", "1"), token)["items"].isEmpty)
                assertEquals(0, call(get("$agencyInbox/unread-count"), token)["count"].asInt())
                assertEquals(0, call(post("$agencyInbox/read-all"), token)["updated"].asInt())
            }
            call(post("$agencyInbox/${notice["id"].asText()}/read"), consultant, status = 404)
            assertTrue(noticeRemainsUnread(notice["id"].asText()) == true)
            call(put("$base/pool-prospect/release"), admin)
            call(post("$base/pool-prospect/claim"), consultant)
            assertEquals(listOf("pool-prospect"), call(get(base), consultant)["items"].map { it["id"].asText() })
            assertFalse(call(get(agencyInbox), consultant)["items"].isEmpty)
            assertTrue(call(get(base), colleague)["items"].isEmpty)
            assertTrue(call(get(agencyInbox), colleague)["items"].isEmpty)
        }

        private fun openProspect(id: String) {
            jdbc.update(
                """insert into support_trial_requests(id,code,full_name,phone_key,phone,email,need,status,language,created_at,updated_at)
                values (?,?,'Prospect','0901000099','0901000099','prospect@example.test','Demo','OPEN','vi',now(),now())""",
                id,
                id,
            )
        }

        @Test fun `consultant acquires own prospects and new hotels without administrator role`() {
            val token = member("sales-person", role = "CONSULTANT")
            openProspect("prospect-sales")
            val base = "/api/support/trial-requests"
            val claimed = call(post("$base/prospect-sales/claim"), token)
            assertTrue(claimed["canHandle"].asBoolean())
            assertEquals("prospect@example.test", claimed["email"].asText())
            val mine = call(get(base).param("mine", "true"), token)["items"]
            assertEquals(1, mine.size())
            assertTrue(mine.first()["canHandle"].asBoolean())
            val assignment =
                call(get("/api/agency/workspace/assignments").param("kind", "TRIAL_REQUEST").param("targetId", "prospect-sales"), token)
            assertEquals("sales-person", assignment.single()["accountId"].asText())
            val created = call(post("/api/property/accommodations"), token, customer("SALES", "sales-owner@example.test"), 201)
            call(get("/api/property/accommodations/" + created["id"].asText()), token)
            assertEquals(1, call(get("/api/property/accommodations"), token)["items"].size())
            call(get("/api/property/accommodations/$hotel"), token, status = 404)
            call(post("$base/prospect-sales/claim"), otherAgency, status = 409)
        }

        @Test fun `consultant can add another property for an owner with any assigned property`() {
            val token = member("owner-consultant", role = "CONSULTANT")
            val ownerId = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, hotel)!!
            val second =
                call(
                    post("/api/property/accommodations"),
                    agency,
                    mapOf("accommodation" to mapOf("name" to "Second", "code" to "SECOND", "type" to "villa"), "ownerId" to ownerId),
                    201,
                )["id"].asText()
            // The query's first property remains outside this consultant's scope.
            val last = listOf(hotel, second).sorted().last()
            call(
                put("/api/agency/workspace/assignments"),
                agency,
                mapOf(
                    "kind" to "ACCOMMODATION",
                    "targetId" to last,
                    "responsibility" to "CUSTOMER_CARE",
                    "membershipId" to "membership-owner-consultant",
                    "expectedAssignmentId" to null,
                ),
            )
            val created =
                call(
                    post("/api/property/accommodations"),
                    token,
                    mapOf("accommodation" to mapOf("name" to "Third", "code" to "THIRD", "type" to "villa"), "ownerId" to ownerId),
                    201,
                )
            call(get("/api/property/accommodations/" + created["id"].asText()), token)
            assertEquals(2, call(get("/api/property/accommodations"), token)["items"].size())
        }

        @Test fun `reassignment updates access atomically and rejects stale inactive or foreign targets`() {
            val first = member("first-care")
            val second = member("second-care")
            val path = "/api/agency/workspace/assignments"
            val body =
                mapOf(
                    "kind" to "ACCOMMODATION",
                    "targetId" to hotel,
                    "responsibility" to "CUSTOMER_CARE",
                    "membershipId" to "membership-first-care",
                    "expectedAssignmentId" to null,
                )
            call(put(path), first, body, 403)
            call(put(path), otherAgency, body, 403)
            val rows = call(put(path), agency, body)
            val prior = rows.single { it["responsibility"].asText() == "CUSTOMER_CARE" }["id"].asText()
            call(get("/api/property/accommodations/$hotel"), first)
            call(get("/api/property/accommodations/$hotel"), second, status = 404)
            val updated = call(put(path), agency, body + mapOf("membershipId" to "membership-second-care", "expectedAssignmentId" to prior))
            val next = updated.single { it["responsibility"].asText() == "CUSTOMER_CARE" }["id"].asText()
            call(get("/api/property/accommodations/$hotel"), first, status = 404)
            call(get("/api/property/accommodations/$hotel"), second)
            call(put(path), agency, body + mapOf("expectedAssignmentId" to prior), 409)
            jdbc.update("update agency_accounts set is_active=false where id='first-care'")
            call(put(path), agency, body + mapOf("expectedAssignmentId" to next), 409)
            call(put(path), agency, body + mapOf("membershipId" to "foreign", "expectedAssignmentId" to next), 409)
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from agency_client_assignments where id=? and ends_at is not null",
                    Int::class.java,
                    prior,
                ),
            )
            call(put(path), agency, body + mapOf("membershipId" to null, "expectedAssignmentId" to next))
            call(get("/api/property/accommodations/$hotel"), second, status = 404)
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from agency_client_assignments where membership_id='membership-second-care' and ends_at is null",
                    Int::class.java,
                ),
            )
        }

        @Test fun `concurrent assignments have one winner and do not overwrite its access`() {
            member("race-care-a")
            member("race-care-b")
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val jobs =
                    listOf("race-care-a", "race-care-b").map { id ->
                        pool.submit<Int> {
                            start.await()
                            mvc
                                .perform(
                                    put("/api/agency/workspace/assignments")
                                        .header("Authorization", "Bearer $agency")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(
                                            json.writeValueAsString(
                                                mapOf(
                                                    "kind" to "ACCOMMODATION",
                                                    "targetId" to hotel,
                                                    "responsibility" to "CUSTOMER_CARE",
                                                    "membershipId" to "membership-$id",
                                                    "expectedAssignmentId" to null,
                                                ),
                                            ),
                                        ),
                                ).andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(200, 409), jobs.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                assertEquals(
                    1,
                    jdbc.queryForObject(
                        "select count(*) from agency_client_assignments where accommodation_id=? and responsibility='CUSTOMER_CARE' and ends_at is null",
                        Int::class.java,
                        hotel,
                    ),
                )
            } finally {
                pool.shutdownNow()
            }
        }

        @Test fun `assignment privilege is editable independently of membership and platform access`() {
            val token = member("assigned-care")
            val before = call(get(accessPath()), admin)
            call(
                post(accessPath() + "/permissions/revoke"),
                admin,
                mapOf(
                    "expectedRevision" to before["revision"].asLong(),
                    "permissionCodes" to listOf("admin.client.assign"),
                ),
            )
            assertFalse(call(get("/api/agency/workspace"), agency)["canAssign"].asBoolean())
            assertTrue(call(get("/api/agency/workspace"), agency)["canManage"].asBoolean())
            call(
                put("/api/agency/workspace/assignments"),
                agency,
                mapOf(
                    "kind" to "ACCOMMODATION",
                    "targetId" to hotel,
                    "responsibility" to "CUSTOMER_CARE",
                    "membershipId" to "membership-assigned-care",
                    "expectedAssignmentId" to null,
                ),
                403,
            )
            call(get("/api/property/accommodations/$hotel"), token, status = 404)
        }

        @Test fun `released prospects lose old assignment and completed prospects do not block member departure`() {
            val token = member("prospect-care", role = "CONSULTANT")
            val base = "/api/support/trial-requests"
            openProspect("released-prospect")
            call(post("$base/released-prospect/claim"), token)
            call(put("$base/released-prospect/release"), admin)
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from agency_client_assignments where trial_request_id='released-prospect' and ends_at is null",
                    Int::class.java,
                ),
            )
            call(post("$base/released-prospect/claim"), otherAgency)
            call(put("$base/released-prospect/status"), token, mapOf("status" to "COMPLETED"), 403)
            openProspect("completed-prospect")
            call(post("$base/completed-prospect/claim"), token)
            call(put("$base/completed-prospect/status"), token, mapOf("status" to "COMPLETED"))
            call(post("/api/agency/workspace/members/membership-prospect-care/end"), agency, status = 204)
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from agency_client_assignments where membership_id='membership-prospect-care' and ends_at is null",
                    Int::class.java,
                ),
            )
        }

        private fun memberInput(
            email: String,
            role: String = "CUSTOMER_CARE",
        ) = mapOf("email" to email, "name" to "Nguyễn Hương", "password" to password, "role" to role)

        @Test fun `administrator creates a new personal account directly inside their own Agency`() {
            val result = call(post("/api/agency/workspace/members"), agency, memberInput("direct-care@example.test"), 201)
            assertFalse(result.has("password"))
            assertFalse(result.has("passwordHash"))
            assertEquals("CUSTOMER_CARE", result["role"].asText())
            assertEquals("Nguyễn Hương", result["name"].asText())
            val token = signIn("AGENCY", "direct-care@example.test")
            val workspace = call(get("/api/agency/workspace"), token)
            assertEquals(agencyId, workspace["organizationId"].asText())
            assertEquals(result["id"].asText(), workspace["currentMembershipId"].asText())
            val grants = call(get(accessPath(result["accountId"].asText())), admin)["permissionCodes"].map { it.asText() }
            assertTrue("admin.ticket.reply" in grants)
            assertFalse("admin.access.update" in grants)
            call(post("/api/agency/workspace/members"), token, memberInput("not-admin@example.test"), 403)
            call(post("/api/agency/workspace/members"), owner, memberInput("owner-create@example.test"), 403)
            call(post("/api/agency/workspace/members"), admin, memberInput("admin-create@example.test"), 403)
        }

        @Test fun `account creation never attaches existing accounts or changes their credentials even after departure`() {
            val existing = member("existing-care")
            val hash = credentialHash("existing-care")
            for (token in listOf(agency, otherAgency)) {
                call(post("/api/agency/workspace/members"), token, memberInput("EXISTING-CARE@example.test"), 409)
            }
            call(post("/api/agency/workspace/members/membership-existing-care/end"), agency, status = 204)
            call(post("/api/agency/workspace/members"), otherAgency, memberInput("existing-care@example.test"), 409)
            assertEquals(
                hash,
                credentialHash("existing-care"),
            )
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from agency_memberships where account_id='existing-care'", Int::class.java),
            )
            call(get("/api/agency/workspace"), existing, status = 401)
        }

        @Test fun `direct account creation validates input and cannot delegate privileges absent from creator`() {
            val path = "/api/agency/workspace/members"
            for (body in listOf(
                memberInput("bad@example.test") + mapOf("password" to "short"),
                memberInput("not-email"),
                memberInput("bad-role@example.test", "OWNER"),
                memberInput("blank@example.test") + mapOf("name" to " "),
            )) {
                call(post(path), agency, body, 400)
            }
            val before = jdbc.queryForObject("select count(*) from agency_accounts", Int::class.java)
            val grants = call(get(accessPath()), admin)
            call(
                post(accessPath() + "/permissions/revoke"),
                admin,
                mapOf("permissionCodes" to listOf("admin.ticket.reply"), "expectedRevision" to grants["revision"].asLong()),
            )
            call(post(path), agency, memberInput("escalation@example.test"), 403)
            assertEquals(before, jdbc.queryForObject("select count(*) from agency_accounts", Int::class.java))
        }

        @Test fun `concurrent organizations cannot provision the same Agency login twice`() {
            val executor =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            val ready = java.util.concurrent.CountDownLatch(2)
            val go = java.util.concurrent.CountDownLatch(1)
            try {
                val results =
                    listOf(agency, otherAgency).map { token ->
                        executor.submit<Int> {
                            ready.countDown()
                            go.await()
                            mvc
                                .perform(
                                    post("/api/agency/workspace/members")
                                        .header("Authorization", "Bearer $token")
                                        .contentType(
                                            MediaType.APPLICATION_JSON,
                                        ).content(json.writeValueAsString(memberInput("concurrent-new@example.test"))),
                                ).andReturn()
                                .response.status
                        }
                    }
                assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS))
                go.countDown()
                assertEquals(listOf(201, 409), results.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                assertEquals(
                    1,
                    jdbc.queryForObject("select count(*) from agency_accounts where email='concurrent-new@example.test'", Int::class.java),
                )
                assertEquals(
                    1,
                    jdbc.queryForObject(
                        "select count(*) from agency_memberships where account_id=(select id from agency_accounts where email='concurrent-new@example.test')",
                        Int::class.java,
                    ),
                )
            } finally {
                go.countDown()
                executor.shutdownNow()
            }
        }

        @Test fun `concurrent member email moves return reload conflict after waiting on stale identity`() {
            val created = call(post("/api/agency/workspace/members"), agency, memberInput("stale-member@example.test"), 201)
            val path = "/api/agency/workspace/members/${created["id"].asText()}"
            val race =
                com.diid.stayflow.authentication
                    .LoginIdentityConcurrency(jdbc)
            org.mockito.Mockito
                .doAnswer { invocation ->
                    val result = invocation.callRealMethod()
                    race.afterLock()
                    result
                }.`when`(loginIdentities)
                .lockAccounts(org.mockito.ArgumentMatchers.anyList(), org.mockito.ArgumentMatchers.anyList())
            val (saved, rejected) =
                race.race(
                    {
                        call(
                            put(path),
                            agency,
                            mapOf("name" to "Winner", "email" to "stale-winner@example.test") + accountVersion(created),
                        )
                    },
                    {
                        call(
                            put(path),
                            agency,
                            mapOf("name" to "Loser", "email" to "stale-loser@example.test") + accountVersion(created),
                            409,
                        )
                    },
                )
            assertEquals("AGENCY_ACCOUNT_CHANGED", rejected["code"].asText())
            assertTrue(rejected["message"].asText().contains("reload"))
            assertEquals("stale-winner@example.test", saved["email"].asText())
            assertEquals(
                "stale-winner@example.test",
                jdbc.queryForObject("select email from agency_accounts where id=?", String::class.java, created["accountId"].asText()),
            )
            assertEquals(
                identityOf("stale-winner@example.test"),
                jdbc.queryForObject(
                    "select login_identity_id from auth_agency_credentials where agency_account_id=?",
                    String::class.java,
                    created["accountId"].asText(),
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from auth_login_identities where email=?",
                    Int::class.java,
                    "stale-loser@example.test",
                ),
            )
        }

        @Test fun `workspace rejects an identity moved while waiting for its login lock`() {
            val created = call(post("/api/agency/workspace/members"), agency, memberInput("workspace-race@example.test"), 201)
            val memberToken = signIn("AGENCY", "workspace-race@example.test")
            val race =
                com.diid.stayflow.authentication
                    .LoginIdentityConcurrency(jdbc)
            org.mockito.Mockito
                .doAnswer { invocation ->
                    val result = invocation.callRealMethod()
                    race.afterLock()
                    result
                }.`when`(loginIdentities)
                .lockAccounts(org.mockito.ArgumentMatchers.anyList(), org.mockito.ArgumentMatchers.anyList())
            val (updated, rejected) =
                race.race(
                    {
                        call(
                            put("/api/agency/workspace/members/${created["id"].asText()}"),
                            agency,
                            mapOf("name" to "Changed", "email" to "workspace-moved@example.test") + accountVersion(created),
                        )
                    },
                    { call(get("/api/agency/workspace"), memberToken, status = 403) },
                )
            assertEquals("AGENCY_FORBIDDEN", rejected["code"].asText())
            assertEquals("workspace-moved@example.test", updated["email"].asText())
            val freshToken = signIn("AGENCY", "workspace-moved@example.test")
            call(get("/api/agency/workspace"), freshToken)
        }

        @Test fun `login lock order lets Agency sign in finish while member email changes`() {
            val created = call(post("/api/agency/workspace/members"), agency, memberInput("racing-member@example.test"), 201)
            val subject =
                com.diid.stayflow.authentication.domain.model.Subject(
                    com.diid.stayflow.authentication.domain.model.SubjectType.AGENCY,
                    created["accountId"].asText(),
                    null,
                )
            val race =
                com.diid.stayflow.authentication
                    .LoginIdentityConcurrency(jdbc)
            org.mockito.Mockito
                .doAnswer { invocation ->
                    val result = invocation.callRealMethod()
                    race.afterLock()
                    result
                }.`when`(loginIdentities)
                .findBySubject(subject, true)
            val (challenge, updated) =
                race.race(
                    {
                        call(
                            post("/api/authentication/otp/request"),
                            null,
                            mapOf(
                                "type" to "AGENCY",
                                "email" to "racing-member@example.test",
                                "password" to password,
                            ),
                        )
                    },
                    {
                        call(
                            put("/api/agency/workspace/members/${created["id"].asText()}"),
                            agency,
                            mapOf("name" to "Changed", "email" to "racing-renamed@example.test") + accountVersion(created),
                        )
                    },
                )
            assertEquals("racing-renamed@example.test", updated["email"].asText())
            assertFalse(challenge["challengeId"].asText().isBlank())
            assertEquals(
                identityOf("racing-renamed@example.test"),
                jdbc.queryForObject(
                    "select login_identity_id from auth_agency_credentials where agency_account_id=?",
                    String::class.java,
                    subject.id,
                ),
            )
        }

        @Test fun `login lock order lets Agency sign in finish while its member permissions change`() {
            val memberToken = member("zz-racing-permissions")
            call(get("$accessBase/me"), memberToken)
            assertTrue(agencyAccountId < "zz-racing-permissions")
            val subject =
                com.diid.stayflow.authentication.domain.model.Subject(
                    com.diid.stayflow.authentication.domain.model.SubjectType.AGENCY,
                    "zz-racing-permissions",
                    null,
                )
            val path = accessPath(subject.id)
            val before = call(get(path), agency)
            val race =
                com.diid.stayflow.authentication
                    .LoginIdentityConcurrency(jdbc)
            org.mockito.Mockito
                .doAnswer { invocation ->
                    val result = invocation.callRealMethod()
                    race.afterLock()
                    result
                }.`when`(loginIdentities)
                .findBySubject(subject, true)
            val (challenge, updated) =
                race.race(
                    {
                        call(
                            post("/api/authentication/otp/request"),
                            body =
                                mapOf(
                                    "type" to "AGENCY",
                                    "email" to "zz-racing-permissions@example.test",
                                    "password" to password,
                                ),
                        )
                    },
                    {
                        call(
                            post(path + "/permissions/revoke"),
                            agency,
                            mapOf(
                                "expectedRevision" to before["revision"].asLong(),
                                "permissionCodes" to listOf("admin.ticket.reply"),
                            ),
                        )
                    },
                )
            assertFalse(challenge["challengeId"].asText().isBlank())
            assertEquals(before["revision"].asLong() + 1, updated["revision"].asLong())
            assertFalse(updated["permissionCodes"].any { it.asText() == "admin.ticket.reply" })
        }

        @Test fun `login lock order makes Staff email change conflict with concurrent Owner creation without deadlock`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            val base = "/api/staff/accommodations/$hotel/staff"
            val staff = call(post(base), owner, staffInput("racing-staff@example.test"), 201)
            val original = identityOf("racing-staff@example.test")
            val email = "racing-owner@example.test"
            val race = ownerCreationRace(email)
            val (created, rejected) =
                race.race(
                    {
                        createOwner.execute(
                            com.diid.stayflow.authentication.application.command
                                .CreateOwnerAccountCommand("Owner", email, null, password),
                        )
                    },
                    { call(put("$base/${staff["id"].asText()}"), owner, mapOf("name" to "Staff", "email" to email), 409) },
                )
            assertEquals("STAFF_EMAIL_EXISTS", rejected["code"].asText())
            assertEquals(original, identityOf("racing-staff@example.test"))
            assertEquals(
                "racing-staff@example.test",
                jdbc.queryForObject(
                    "select email from accommodation_staffs where id=?",
                    String::class.java,
                    staff["id"].asText(),
                ),
            )
            assertEquals(
                created.id,
                jdbc.queryForObject("select subject_id from hotel_login_emails where email=?", String::class.java, email),
            )
        }

        @Test fun `login lock order makes concurrent Staff and Owner creation return the namespace conflict`() {
            capacityPlan(rooms = 20, staff = 10)
            cover(hotel)
            val email = "racing-create@example.test"
            val race = ownerCreationRace(email)
            val (created, rejected) =
                race.race(
                    {
                        createOwner.execute(
                            com.diid.stayflow.authentication.application.command
                                .CreateOwnerAccountCommand("Owner", email, null, password),
                        )
                    },
                    { call(post("/api/staff/accommodations/$hotel/staff"), owner, staffInput(email), 409) },
                )
            assertEquals("STAFF_EMAIL_EXISTS", rejected["code"].asText())
            assertEquals(
                created.id,
                jdbc.queryForObject("select subject_id from hotel_login_emails where email=?", String::class.java, email),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from accommodation_staffs where email=?", Int::class.java, email))
        }

        private fun ownerCreationRace(email: String): com.diid.stayflow.authentication.LoginIdentityConcurrency {
            val race =
                com.diid.stayflow.authentication
                    .LoginIdentityConcurrency(jdbc)
            org.mockito.Mockito
                .doAnswer { invocation ->
                    invocation.callRealMethod()
                    race.afterLock()
                    null
                }.`when`(loginIdentities)
                .lockEmail(email)
            return race
        }

        private fun accountVersion(member: JsonNode) = mapOf("expectedUpdatedAt" to member["updatedAt"].asText())

        @Test fun `member profile edit is scoped versioned and revokes sessions only when login changes`() {
            val created = call(post("/api/agency/workspace/members"), agency, memberInput("profile-care@example.test"), 201)
            val token = signIn("AGENCY", "profile-care@example.test")
            val path = "/api/agency/workspace/members/" + created["id"].asText()
            val edit =
                mapOf("name" to "Updated person", "email" to "profile-care@example.test", "phone" to "0901234567") + accountVersion(created)
            call(put(path), otherAgency, edit, 404)
            call(put(path), token, edit, 403)
            val saved = call(put(path), agency, edit)
            assertEquals("0901234567", saved["phone"].asText())
            assertEquals("Updated person", call(get("/api/authentication/me"), token)["name"].asText())
            call(put(path), agency, edit, 409)
            call(put(path), agency, edit + accountVersion(saved) + mapOf("email" to "agency@example.test"), 409)
            val renamed = call(put(path), agency, edit + accountVersion(saved) + mapOf("email" to "profile-new@example.test"))
            assertEquals("profile-new@example.test", renamed["email"].asText())
            call(get("/api/authentication/me"), token, status = 401)
            jdbc.update(
                "update auth_challenges set resend_available_at=created_at where subject_type='AGENCY' and subject_id=?",
                created["accountId"].asText(),
            )
            assertEquals(
                created["accountId"].asText(),
                call(get("/api/authentication/me"), signIn("AGENCY", "profile-new@example.test"))["id"].asText(),
            )
        }

        @Test fun `pause and reactivate preserve credentials membership and individual grants`() {
            val created = call(post("/api/agency/workspace/members"), agency, memberInput("paused-care@example.test"), 201)
            val token = signIn("AGENCY", "paused-care@example.test")
            val path = "/api/agency/workspace/members/" + created["id"].asText() + "/status"
            val access = call(get(accessPath(created["accountId"].asText())), admin)["permissionCodes"]
            call(put(path), otherAgency, accountVersion(created) + mapOf("active" to false), 404)
            val paused = call(put(path), agency, accountVersion(created) + mapOf("active" to false))
            assertFalse(paused["active"].asBoolean())
            call(get("/api/agency/workspace"), token, status = 401)
            assertTrue(call(get("/api/agency/workspace"), agency)["members"].any { it["id"] == created["id"] && !it["active"].asBoolean() })
            call(put(path), agency, accountVersion(created) + mapOf("active" to true), 409)
            val restored = call(put(path), agency, accountVersion(paused) + mapOf("active" to true))
            assertTrue(restored["active"].asBoolean())
            assertEquals(created["id"], restored["id"])
            assertEquals(access, call(get(accessPath(created["accountId"].asText())), admin)["permissionCodes"])
            jdbc.update(
                "update auth_challenges set resend_available_at=created_at where subject_type='AGENCY' and subject_id=?",
                created["accountId"].asText(),
            )
            call(get("/api/agency/workspace"), signIn("AGENCY", "paused-care@example.test"))
        }

        @Test fun `last administrator and assigned clients prevent account suspension`() {
            val current = call(get("/api/agency/workspace"), agency)
            val founder = current["members"].single { it["id"] == current["currentMembershipId"] }
            val denied =
                call(
                    put("/api/agency/workspace/members/${founder["id"].asText()}/status"),
                    agency,
                    accountVersion(founder) + mapOf("active" to false),
                    409,
                )
            assertEquals("AGENCY_LAST_ADMINISTRATOR", denied["code"].asText())
            val created = call(post("/api/agency/workspace/members"), agency, memberInput("assigned-care@example.test"), 201)
            jdbc.update(
                """insert into agency_client_assignments(id,organization_id,membership_id,accommodation_id,responsibility,assigned_by_membership_id,starts_at)
                values ('pause-assignment',?,?,?,'CUSTOMER_CARE',?,now())""",
                agencyId,
                created["id"].asText(),
                hotel,
                founder["id"].asText(),
            )
            val blocked =
                call(
                    put("/api/agency/workspace/members/${created["id"].asText()}/status"),
                    agency,
                    accountVersion(created) + mapOf("active" to false),
                    409,
                )
            assertEquals("AGENCY_HANDOVER_REQUIRED", blocked["code"].asText())
            assertTrue(
                jdbc.queryForObject(
                    "select is_active from agency_accounts where id=?",
                    Boolean::class.java,
                    created["accountId"].asText(),
                )!!,
            )
        }

        @Test fun `concurrent administrators cannot suspend each other or deadlock the organization`() {
            val peer = call(post("/api/agency/workspace/members"), agency, memberInput("peer-admin@example.test", "ADMINISTRATOR"), 201)
            val peerToken = signIn("AGENCY", "peer-admin@example.test")
            val workspace = call(get("/api/agency/workspace"), agency)
            val founder = workspace["members"].single { it["id"] == workspace["currentMembershipId"] }
            // This check concerns account-lock ordering, so remove the founder's fixture hotel responsibility.
            jdbc.update("update agency_client_assignments set ends_at=now() where organization_id=?", agencyId)
            val executor =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            val ready = java.util.concurrent.CountDownLatch(2)
            val go = java.util.concurrent.CountDownLatch(1)
            try {
                val futures =
                    listOf(agency to peer, peerToken to founder).map { (token, target) ->
                        executor.submit<Int> {
                            ready.countDown()
                            go.await()
                            mvc
                                .perform(
                                    put("/api/agency/workspace/members/${target["id"].asText()}/status")
                                        .header("Authorization", "Bearer $token")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(json.writeValueAsString(accountVersion(target) + mapOf("active" to false))),
                                ).andReturn()
                                .response.status
                        }
                    }
                assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS))
                go.countDown()
                val statuses = futures.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }
                assertEquals(1, statuses.count { it == 200 })
                assertTrue(statuses.all { it in setOf(200, 401, 403) })
                assertEquals(
                    1,
                    jdbc.queryForObject(
                        "select count(*) from agency_memberships m join agency_accounts a on a.id=m.account_id where m.organization_id=? and m.ended_at is null and m.is_administrator and a.is_active",
                        Int::class.java,
                        agencyId,
                    ),
                )
            } finally {
                go.countDown()
                executor.shutdownNow()
            }
        }

        private fun qrBody(
            label: String = "StayFlow",
            revision: String? = null,
        ): Map<String, Any?> {
            val image = java.awt.image.BufferedImage(32, 32, java.awt.image.BufferedImage.TYPE_INT_RGB)
            val output = java.io.ByteArrayOutputStream()
            javax.imageio.ImageIO.write(image, "png", output)
            return mapOf(
                "label" to label,
                "imageBase64" to Base64.getEncoder().encodeToString(output.toByteArray()),
                "expectedRevision" to revision,
            )
        }

        @Test fun `catalog preserves landing limits and does not create payment orders`() {
            val plans = call(get("/api/subscriptions/plans"), owner)
            assertEquals(4, plans.count { it["kind"].asText() == "COMBO" })
            // The foundation, six clusters and three capacity items are sold independently; the trial is never for sale.
            assertEquals(7, plans.count { it["kind"].asText() in setOf("BASE", "FEATURE") && it["available"].asBoolean() })
            assertEquals(3, plans.count { it["kind"].asText() == "CAPACITY" && it["available"].asBoolean() })
            for ((code, limits) in mapOf(
                "CAPACITY_PROPERTY" to listOf(1, 0, 0),
                "CAPACITY_ROOMS" to listOf(0, 10, 0),
                "CAPACITY_STAFF" to listOf(0, 0, 5),
            )) {
                val capacity = plans.single { it["code"].asText() == code }
                assertEquals(
                    limits,
                    listOf(capacity["propertyLimit"].asInt(), capacity["roomLimit"].asInt(), capacity["staffLimit"].asInt()),
                )
                assertTrue(capacity["permissionCodes"].isEmpty)
            }
            assertTrue(plans.none { it["code"].asText() == "TRIAL" })
            assertEquals(1, plans.single { it["code"].asText() == "STARTER" }["propertyLimit"].asInt())
            assertEquals(1, plans.single { it["code"].asText() == "PRO" }["propertyLimit"].asInt())
            assertEquals(2, plans.single { it["code"].asText() == "BUSINESS" }["propertyLimit"].asInt())
            assertTrue(plans.single { it["code"].asText() == "ENTERPRISE" }["propertyLimit"].isNull)
            assertEquals(349000L, plans.single { it["code"].asText() == "STARTER" }["prices"].first()["amount"].asLong())
            assertTrue(jdbc.queryForObject("select to_regclass('subscription_orders') is null", Boolean::class.java)!!)
        }

        @Test fun `QR CRUD stays scoped and never grants a payment confirmation action`() {
            val path = "/api/subscriptions/payment-qrs/agencies/$agencyId"
            assertTrue(call(get("/api/subscriptions/accommodations/$hotel/payment-qr"), owner)["qr"].isNull)
            val company = call(put("/api/subscriptions/payment-qrs/company"), admin, qrBody())["qr"]
            assertTrue(company["imageDataUrl"].asText().startsWith("data:image/png;base64,"))
            // No automatic switch to the company QR when this Agency's QR has not been configured.
            assertTrue(call(get("/api/subscriptions/accommodations/$hotel/payment-qr"), owner)["qr"].isNull)
            call(put(path), agency, qrBody(), 403)
            call(put(path), owner, qrBody(), 403)
            val saved = call(put(path), admin, qrBody())["qr"]
            call(get(path), otherAgency, status = 404)
            call(get("/api/subscriptions/accommodations/$hotel/payment-qr"), otherAgency, status = 404)
            assertEquals(saved, call(get(path), agency)["qr"])
            assertEquals(saved, call(get("/api/subscriptions/accommodations/$hotel/payment-qr"), owner)["qr"])
            call(get(path), owner, status = 403)
            call(put(path), admin, qrBody(), 409)
            val updated = call(put(path), admin, qrBody("Updated", saved["revision"].asText()))["qr"]
            call(delete(path).param("expectedRevision", saved["revision"].asText()), admin, status = 409)
            call(delete(path).param("expectedRevision", updated["revision"].asText()), admin, status = 204)
            val recreated = call(put(path), admin, qrBody())["qr"]
            assertTrue(recreated["revision"] != saved["revision"])
            call(put(path), admin, qrBody("Stale", saved["revision"].asText()), 409)
        }

        @Test fun `QR write authority cannot be delegated to Agency administrators or members`() {
            val memberToken = member("qr-member")
            call(get("$accessBase/me"), agency)
            call(get("$accessBase/me"), memberToken)
            for (id in listOf(agencyAccountId, "qr-member")) {
                val access = call(get(accessPath(id)), admin)
                call(
                    post(accessPath(id) + "/permissions/grant"),
                    admin,
                    mapOf("expectedRevision" to access["revision"].asLong(), "permissionCodes" to listOf("admin.agency.update")),
                )
            }
            assertTrue(call(get("$accessBase/me"), agency)["permissionCodes"].any { it.asText() == "admin.agency.update" })
            assertTrue(call(get("$accessBase/me"), memberToken)["permissionCodes"].any { it.asText() == "admin.agency.update" })
            val paths =
                listOf(
                    "/api/subscriptions/payment-qrs/company",
                    "/api/subscriptions/payment-qrs/agencies/$agencyId",
                    "/api/subscriptions/payment-qrs/agencies/$otherAgencyId",
                )
            for (path in paths) {
                for (token in listOf(agency, memberToken, otherAgency, owner)) {
                    call(put(path), token, qrBody(), 403)
                }
                val saved = call(put(path), admin, qrBody())["qr"]
                val revision = saved["revision"].asText()
                for (token in listOf(agency, memberToken, otherAgency, owner)) {
                    call(put(path), token, qrBody("Attempted replacement", revision), 403)
                    call(delete(path).param("expectedRevision", revision), token, status = 403)
                }
                call(put(path), body = qrBody(), status = 401)
                call(delete(path).param("expectedRevision", revision), status = 401)
                assertEquals(saved, call(get(path), admin)["qr"])
            }
        }

        @Test fun `QR reads isolate organizations properties and ended membership`() {
            val path = "/api/subscriptions/payment-qrs/agencies/$agencyId"
            val saved = call(put(path), admin, qrBody())["qr"]
            val memberToken = member("qr-reader")
            assertEquals(saved, call(get(path), memberToken)["qr"])
            assertEquals(listOf(agencyId), call(get("/api/subscriptions/payment-qr-scopes"), memberToken).map { it["id"].asText() })
            call(get("/api/subscriptions/payment-qrs/company"), memberToken, status = 404)
            call(get("/api/subscriptions/payment-qrs/agencies/$otherAgencyId"), memberToken, status = 404)
            call(get("/api/subscriptions/accommodations/$hotel/payment-qr"), memberToken, status = 404)
            val foreignHotel =
                call(
                    post("/api/property/accommodations"),
                    otherAgency,
                    customer("FOREIGN", "foreign@example.test"),
                    201,
                )["id"].asText()
            call(get("/api/subscriptions/accommodations/$foreignHotel/payment-qr"), owner, status = 404)
            call(get("/api/subscriptions/payment-qr-scopes"), owner, status = 403)
            call(get(path), status = 401)
            jdbc.update("update agency_memberships set ended_at=now() where account_id='qr-reader'")
            // Losing the current employment invalidates authentication itself, before QR authorization.
            call(get(path), memberToken, status = 401)
            call(get("/api/subscriptions/payment-qr-scopes"), memberToken, status = 401)
        }

        @Test fun `QR rejects a platform administrator deactivated after login`() {
            val path = "/api/subscriptions/payment-qrs/company"
            val saved = call(put(path), admin, qrBody())["qr"]
            jdbc.update("update admins set is_active=false where id='admin'")
            call(get(path), admin, status = 401)
            call(put(path), admin, qrBody("Blocked", saved["revision"].asText()), 401)
            call(delete(path).param("expectedRevision", saved["revision"].asText()), admin, status = 401)
            jdbc.update("update admins set is_active=true where id='admin'")
            assertEquals(saved, call(get(path), admin)["qr"])
        }

        @Test fun `QR rejects missing organizations malformed image and oversized input`() {
            call(put("/api/subscriptions/payment-qrs/agencies/missing"), admin, qrBody(), 404)
            call(
                put("/api/subscriptions/payment-qrs/company"),
                admin,
                qrBody() + mapOf("imageBase64" to Base64.getEncoder().encodeToString("<svg/>".toByteArray())),
                400,
            )
            call(put("/api/subscriptions/payment-qrs/company"), admin, qrBody() + mapOf("imageBase64" to "a".repeat(1398105)), 400)
            call(put("/api/subscriptions/payment-qrs/company"), admin, qrBody(" "), 400)
        }

        @Test fun `concurrent QR edits have one winner and preserve its full image record`() {
            val path = "/api/subscriptions/payment-qrs/company"
            val first = call(put(path), admin, qrBody())["qr"]
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val jobs =
                    (1..2).map { n ->
                        pool.submit<Int> {
                            start.await()
                            mvc
                                .perform(
                                    put(
                                        path,
                                    ).header(
                                        "Authorization",
                                        "Bearer $admin",
                                    ).contentType(
                                        MediaType.APPLICATION_JSON,
                                    ).content(json.writeValueAsString(qrBody("QR $n", first["revision"].asText()))),
                                ).andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(200, 409), jobs.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                assertEquals(1, jdbc.queryForObject("select count(*) from subscription_payment_qrs", Int::class.java))
            } finally {
                pool.shutdownNow()
            }
        }

        @Test fun `plan edits are Admin only versioned and preserve assigned retired visibility`() {
            val initial = capacityPlan(rooms = 20, staff = 20)
            cover(hotel)
            val input =
                mapOf(
                    "code" to "CAPACITY_TEST",
                    "name" to "Updated plan",
                    "description" to "Current plan",
                    "propertyLimit" to 2,
                    "roomLimit" to 20,
                    "staffLimit" to 20,
                    "expectedVersionId" to initial["versionId"].asText(),
                    "available" to false,
                    "prices" to listOf(mapOf("months" to 1, "amount" to 2000)),
                    "permissionCodes" to listOf("reporting.report.export"),
                )
            call(put("/api/subscriptions/plans"), owner, input, 403)
            call(put("/api/subscriptions/plans"), agency, input, 403)
            call(
                put("/api/subscriptions/assignments"),
                owner,
                mapOf("months" to 1, "planCode" to "CAPACITY_TEST", "accommodationIds" to listOf(hotel)),
                403,
            )
            call(
                put("/api/subscriptions/assignments"),
                agency,
                mapOf("months" to 1, "planCode" to "CAPACITY_TEST", "accommodationIds" to listOf(hotel)),
                403,
            )
            val updated = call(put("/api/subscriptions/plans"), admin, input)
            val stale = call(put("/api/subscriptions/plans"), admin, input, 409)
            assertEquals("SUBSCRIPTION_PLAN_CHANGED", stale["code"].asText())
            val visible = call(get("/api/subscriptions/plans"), owner).single { it["code"].asText() == "CAPACITY_TEST" }
            assertEquals(updated, visible)
            assertEquals(2000, visible["prices"].first()["amount"].asInt())
            assertTrue(call(get("/api/subscriptions/plans"), agency).none { it["code"].asText() == "CAPACITY_TEST" })
            // The edit applies at once: the plan keeps its own entitlement on top of the foundation every combo carries,
            // and a cluster feature it does not list is refused.
            val foundation =
                jdbc
                    .queryForList(
                        "select e.permission_code from subscription_plan_entitlements e join subscription_plan_versions v " +
                            "on v.id=e.plan_version_id where v.kind='BASE' and v.is_current",
                        String::class.java,
                    ).filterNotNull()
                    .toSet()
            assertTrue(foundation.none { it.startsWith("reporting.report.") })
            val access = call(get("/api/authorization/accommodations/$hotel/me"), owner)
            assertEquals(foundation + "reporting.report.export", access["permissionCodes"].map { it.asText() }.toSet())
            val restricted = call(get("/api/reporting/accommodations/$hotel/reports"), owner, status = 403)
            assertEquals("SUBSCRIPTION_FEATURE_UNAVAILABLE", restricted["code"].asText())
            val unknown =
                input + mapOf("expectedVersionId" to updated["versionId"].asText(), "permissionCodes" to listOf("unknown.feature"))
            call(put("/api/subscriptions/plans"), admin, unknown, 400)
            assertEquals(updated, call(get("/api/subscriptions/plans"), admin).single { it["code"].asText() == "CAPACITY_TEST" })
        }

        @Test fun `coverage rejects mixed owners duplicate properties a second subscription and stale writes`() {
            capacityPlan(rooms = 20, staff = 20)
            val second = secondProperty()
            val foreign =
                call(
                    post("/api/property/accommodations"),
                    otherAgency,
                    customer("FOREIGN", "foreign-owner@example.test"),
                    201,
                )["id"].asText()
            val foreignOwner = signIn("OWNER", "foreign-owner@example.test")
            // The foreign Owner's own trial is not what this test is about.
            dropTrial()
            call(
                put("/api/subscriptions/assignments"),
                admin,
                mapOf(
                    "months" to 1,
                    "planCode" to "CAPACITY_TEST",
                    "accommodationIds" to listOf(hotel, foreign),
                ),
                400,
            )
            call(
                put("/api/subscriptions/assignments"),
                admin,
                mapOf(
                    "months" to 1,
                    "planCode" to "CAPACITY_TEST",
                    "accommodationIds" to listOf(hotel, hotel),
                ),
                400,
            )
            assertEquals(0, call(get("/api/subscriptions/assignments"), admin).size())
            val assigned = cover(hotel, second)
            // An Owner holds one subscription: a write that has not seen it never creates a second one.
            val another =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf(
                        "months" to 1,
                        "planCode" to "CAPACITY_TEST",
                        "accommodationIds" to listOf(second),
                    ),
                    409,
                )
            assertEquals("SUBSCRIPTION_CHANGED", another["code"].asText())
            assertEquals(1, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
            val input =
                mapOf(
                    "subscriptionId" to assigned["id"].asText(),
                    "expectedRevision" to assigned["revision"].asText(),
                    "planCode" to "CAPACITY_TEST",
                    "accommodationIds" to listOf(hotel),
                    "months" to 1,
                )
            val updated = call(put("/api/subscriptions/assignments"), admin, input)
            val stale = call(put("/api/subscriptions/assignments"), admin, input, 409)
            assertEquals("SUBSCRIPTION_CHANGED", stale["code"].asText())
            assertEquals(updated, call(get("/api/subscriptions/assignments"), owner).single())
            assertEquals(0, call(get("/api/subscriptions/assignments"), foreignOwner).size())
            call(get("/api/subscriptions/assignments"), agency, status = 403)
        }

        @Test fun `concurrent plan edits admit one current version and retain the winning configuration`() {
            val initial = capacityPlan(rooms = 20, staff = 20)
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val jobs =
                    listOf(21, 22).map { limit ->
                        pool.submit<Int> {
                            start.await()
                            val input =
                                mapOf(
                                    "code" to "CAPACITY_TEST",
                                    "name" to "Concurrent plan",
                                    "propertyLimit" to 2,
                                    "roomLimit" to limit,
                                    "staffLimit" to 20,
                                    "expectedVersionId" to initial["versionId"].asText(),
                                    "prices" to listOf(mapOf("months" to 1, "amount" to 1000)),
                                    "permissionCodes" to listOf("property.accommodation.read"),
                                )
                            mvc
                                .perform(
                                    put("/api/subscriptions/plans")
                                        .header("Authorization", "Bearer $admin")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(json.writeValueAsString(input)),
                                ).andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(200, 409), jobs.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                val plans = call(get("/api/subscriptions/plans"), admin).filter { it["code"].asText() == "CAPACITY_TEST" }
                assertEquals(1, plans.size)
                assertEquals(2, plans.single()["revision"].asInt())
                assertTrue(plans.single()["roomLimit"].asInt() in setOf(21, 22))
                assertEquals(
                    2,
                    jdbc.queryForObject("select count(*) from subscription_plan_versions where plan_code='CAPACITY_TEST'", Int::class.java),
                )
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }

        private fun publishSelectionCatalog() {
            for ((code, amount) in listOf(
                "BASE" to 1000,
                "GUEST_OPERATIONS" to 200,
                "SERVICES_STOCK" to 300,
                "FINANCE_INVOICING" to 400,
                "OPERATIONS_INSIGHTS" to 500,
            )) {
                val initial = call(get("/api/subscriptions/plans"), admin).single { it["code"].asText() == code }
                call(
                    put("/api/subscriptions/plans"),
                    admin,
                    mapOf(
                        "code" to code,
                        "expectedVersionId" to initial["versionId"].asText(),
                        "name" to initial["name"].asText(),
                        "kind" to initial["kind"].asText(),
                        "propertyLimit" to initial["propertyLimit"].asInt(),
                        "roomLimit" to initial["roomLimit"].asInt(),
                        "staffLimit" to initial["staffLimit"].asInt(),
                        "prices" to listOf(mapOf("months" to 1, "amount" to amount)),
                        "permissionCodes" to initial["permissionCodes"].map { it.asText() },
                        "available" to true,
                    ),
                )
            }
            call(
                put("/api/subscriptions/plans"),
                admin,
                mapOf(
                    "code" to "CHOICE_COMBO",
                    "name" to "Choice fixture",
                    "kind" to "COMBO",
                    "propertyLimit" to 2,
                    "roomLimit" to 50,
                    "staffLimit" to 20,
                    "prices" to listOf(mapOf("months" to 1, "amount" to 1100)),
                    "permissionCodes" to emptyList<String>(),
                    "componentCodes" to listOf("GUEST_OPERATIONS", "SERVICES_STOCK"),
                ),
            )
        }

        private fun selectionInput(
            options: List<String> = emptyList(),
            plan: String = "BASE",
            properties: List<String> = listOf(hotel),
        ) = mapOf("planCode" to plan, "optionCodes" to options, "accommodationIds" to properties, "months" to 1)

        @Test fun `only Admin applies a commercial choice, Owner and Agency only preview it, and plan grants intersect staff grants`() {
            publishSelectionCatalog()
            val input = selectionInput(listOf("SERVICES_STOCK"))
            val preview = call(post("/api/subscriptions/quote"), owner, input)
            assertEquals(1300, preview["amount"].asInt())
            val agencyPreview = call(post("/api/subscriptions/quote"), agency, input)
            assertEquals(1300, agencyPreview["amount"].asInt())
            val ownerApply = input + mapOf("expectedQuote" to preview["token"].asText())
            assertEquals("SUBSCRIPTION_FORBIDDEN", call(put("/api/subscriptions/selection"), owner, ownerApply, 403)["code"].asText())
            val agencyApply = input + mapOf("expectedQuote" to agencyPreview["token"].asText())
            assertEquals("SUBSCRIPTION_FORBIDDEN", call(put("/api/subscriptions/selection"), agency, agencyApply, 403)["code"].asText())
            assertEquals(0, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
            val quote = call(post("/api/subscriptions/quote"), admin, input)
            val selected = call(put("/api/subscriptions/selection"), admin, input + mapOf("expectedQuote" to quote["token"].asText()))
            assertTrue(selected["configured"].asBoolean())
            assertEquals(listOf("SERVICES_STOCK"), selected["optionCodes"].map { it.asText() })
            assertEquals(1300, selected["agreedAmount"].asInt())
            val grants = call(get("/api/authorization/accommodations/$hotel/me"), owner)["permissionCodes"].map { it.asText() }
            assertTrue("inventory.service_order.create" in grants)
            assertFalse("communication.voice.use" in grants)
            assertTrue("task.task.complete" in grants)
            assertTrue("inventory.service_order.update" in grants)
            val employee = staff("chosen-staff", hotel, onDuty = true)
            val staffGrants = call(get("/api/authorization/accommodations/$hotel/me"), employee)["permissionCodes"].map { it.asText() }
            assertFalse("inventory.service_order.create" in staffGrants)
            call(post("/api/subscriptions/quote"), employee, input, 403)
            assertEquals(1, jdbc.queryForObject("select count(*) from subscription_assignment_history", Int::class.java))
            assertEquals("ADMIN", jdbc.queryForObject("select actor_type from owner_subscriptions", String::class.java))
            val startsAt = java.time.Instant.parse(selected["startsAt"].asText())
            assertEquals(
                startsAt.atZone(com.diid.stayflow.subscription.domain.model.OwnerSubscription.BUSINESS_ZONE).plusMonths(1).toInstant(),
                java.time.Instant.parse(selected["expiresAt"].asText()),
            )
        }

        @Test fun `another choice replaces the plan from now at the full price and only the same choice extends the period`() {
            publishSelectionCatalog()
            val input = selectionInput()
            val first =
                call(
                    put("/api/subscriptions/selection"),
                    admin,
                    input + mapOf("expectedQuote" to call(post("/api/subscriptions/quote"), admin, input)["token"].asText()),
                )
            // Owner decision 2026-10-29 (Q38): one subscription, one slot. Another choice ends the current plan at once.
            val change =
                selectionInput(listOf("SERVICES_STOCK")) +
                    mapOf("subscriptionId" to first["id"].asText(), "expectedRevision" to first["revision"].asText())
            val changeQuote = call(post("/api/subscriptions/quote"), admin, change)
            assertEquals("BASE", changeQuote["replacedPlan"]["code"].asText())
            assertEquals(1300, changeQuote["amount"].asInt(), "the full price of the new choice, nothing credited for the old one")
            val changed = call(put("/api/subscriptions/selection"), admin, change + mapOf("expectedQuote" to changeQuote["token"].asText()))
            assertEquals(first["id"], changed["id"], "the Owner's one subscription is replaced in place")
            assertEquals(listOf("SERVICES_STOCK"), changed["optionCodes"].map { it.asText() })
            val startsAt = java.time.Instant.parse(changed["startsAt"].asText())
            assertFalse(startsAt.isBefore(java.time.Instant.parse(first["startsAt"].asText())))
            assertEquals(
                startsAt.atZone(com.diid.stayflow.subscription.domain.model.OwnerSubscription.BUSINESS_ZONE).plusMonths(1).toInstant(),
                java.time.Instant.parse(changed["expiresAt"].asText()),
            )
            assertEquals(1, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
            // The same choice again is a renewal: nothing is replaced and the new month follows the current expiry.
            val renewal =
                selectionInput(listOf("SERVICES_STOCK")) +
                    mapOf("subscriptionId" to changed["id"].asText(), "expectedRevision" to changed["revision"].asText())
            val renewalQuote = call(post("/api/subscriptions/quote"), admin, renewal)
            assertTrue(renewalQuote["replacedPlan"].isNull)
            val renewed =
                call(
                    put("/api/subscriptions/selection"),
                    admin,
                    renewal + mapOf("expectedQuote" to renewalQuote["token"].asText()),
                )
            assertEquals(changed["expiresAt"], renewed["startsAt"])
            // An expired plan is changed like any other: the new one starts now.
            jdbc.update("update owner_subscriptions set starts_at=now()-interval '2 months', expires_at=now()-interval '1 second'")
            val expired = call(get("/api/subscriptions/assignments"), admin).single()
            val late =
                selectionInput() +
                    mapOf("subscriptionId" to expired["id"].asText(), "expectedRevision" to expired["revision"].asText())
            val lateQuote = call(post("/api/subscriptions/quote"), admin, late)
            assertTrue(
                java.time.Instant
                    .parse(lateQuote["startsAt"].asText())
                    .isAfter(
                        java.time.Instant
                            .now()
                            .minusSeconds(60),
                    ),
            )
        }

        @Test fun `an activated combo request applies the combo the Owner chose with its extras`() {
            publishSelectionCatalog()
            val input = selectionInput(listOf("GUEST_OPERATIONS", "SERVICES_STOCK", "OPERATIONS_INSIGHTS"), "CHOICE_COMBO")
            val quote = call(post("/api/subscriptions/quote"), owner, input)
            val submitted = call(post("/api/subscriptions/requests"), owner, input + mapOf("expectedQuote" to quote["token"].asText()), 201)
            assertEquals("CHOICE_COMBO", submitted["planCode"].asText())
            assertEquals(listOf("OPERATIONS_INSIGHTS"), submitted["optionCodes"].map { it.asText() })
            val id = submitted["id"].asText()
            val forwarded =
                call(post("/api/subscriptions/requests/$id/forward"), agency, mapOf("expectedRevision" to submitted["revision"].asText()))
            val activated =
                call(
                    post("/api/subscriptions/requests/$id/activate"),
                    admin,
                    mapOf("expectedRevision" to forwarded["revision"].asText(), "agreedAmount" to 1500),
                )
            assertEquals("CHOICE_COMBO", activated["planCode"].asText())
            assertEquals(listOf("OPERATIONS_INSIGHTS"), activated["optionCodes"].map { it.asText() })
            assertEquals(1500, activated["agreedAmount"].asInt())
        }

        private fun submitNotifiedRequest(properties: List<String> = listOf(hotel)): JsonNode {
            val input = selectionInput(listOf("GUEST_OPERATIONS", "SERVICES_STOCK"), plan = "CHOICE_COMBO", properties = properties)
            val quote = call(post("/api/subscriptions/quote"), owner, input)
            return call(
                post("/api/subscriptions/requests"),
                owner,
                input + mapOf("expectedQuote" to quote["token"].asText()),
                201,
            )
        }

        @Test fun `subscription request notification opens the request without ticket permission and reading does not review it`() {
            publishSelectionCatalog()
            call(
                post(accessPath() + "/permissions/revoke"),
                admin,
                mapOf("expectedRevision" to 0, "permissionCodes" to listOf("admin.ticket.read")),
            )
            val submitted = submitNotifiedRequest()
            val id = submitted["id"].asText()
            val notice = call(get(agencyInbox), agency)["items"].single()
            assertEquals("SUBSCRIPTION_REQUEST_SUBMITTED", notice["kind"].asText())
            assertEquals(id, notice["targetId"].asText())
            assertTrue(notice["accommodationId"].isNull)
            val planName =
                call(get("/api/subscriptions/plans"), admin)
                    .single { it["code"].asText() == submitted["planCode"].asText() }["name"]
                    .asText()
            assertEquals(planName, notice["params"]["planName"].asText())
            assertEquals(1, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            assertEquals(0, call(get(agencyInbox), otherAgency)["items"].size())
            call(get("/api/subscriptions/requests/$id"), otherAgency, status = 404)
            assertEquals(id, call(get("/api/subscriptions/requests/$id"), owner)["id"].asText())
            call(post("$agencyInbox/${notice["id"].asText()}/read"), agency)
            assertEquals(0, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            assertEquals("PENDING_AGENCY", call(get("/api/subscriptions/requests/$id"), agency)["status"].asText())
            assertEquals(0, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
            call(post("/api/subscriptions/requests/$id/cancel"), owner, mapOf("expectedRevision" to submitted["revision"].asText()))
            assertEquals("CANCELLED", call(get("/api/subscriptions/requests/$id"), agency)["status"].asText())
        }

        @Test fun `subscription request notification requires every property assignment and follows revoked review grants`() {
            val second = secondProperty()
            publishSelectionCatalog()
            val partial = member("notice-partial", role = "CONSULTANT")
            val reviewer = member("notice-reviewer")
            val revisions =
                mutableMapOf(
                    "notice-partial" to call(get("$accessBase/me"), partial)["revision"].asLong(),
                    "notice-reviewer" to call(get("$accessBase/me"), reviewer)["revision"].asLong(),
                )
            for (account in listOf("notice-partial", "notice-reviewer")) {
                revisions[account] =
                    call(
                        post(accessPath(account) + "/permissions/grant"),
                        agency,
                        mapOf("expectedRevision" to revisions.getValue(account), "permissionCodes" to listOf("admin.subscription.request")),
                    )["revision"].asLong()
                for (property in if (account == "notice-reviewer") listOf(hotel, second) else listOf(hotel)) {
                    val responsibility = if (account == "notice-reviewer") "CUSTOMER_CARE" else "CONSULTING"
                    // Creating a property assigns consulting to its author; replace that fixture assignment.
                    jdbc.update(
                        "update agency_client_assignments set ends_at=now() where accommodation_id=? and responsibility=? and ends_at is null",
                        property,
                        responsibility,
                    )
                    jdbc.update(
                        "insert into agency_client_assignments(id,organization_id,membership_id,accommodation_id," +
                            "responsibility,assigned_by_membership_id,starts_at) " +
                            "values (?,?,?,?,?,(select id from agency_memberships where account_id=? and ended_at is null),now())",
                        "$account-$property",
                        agencyId,
                        "membership-$account",
                        property,
                        responsibility,
                        agencyAccountId,
                    )
                }
            }
            val submitted = submitNotifiedRequest(listOf(hotel, second))
            val id = submitted["id"].asText()
            val notice = call(get(agencyInbox), reviewer)["items"].single()
            assertEquals(id, notice["targetId"].asText())
            assertEquals(0, call(get(agencyInbox), partial)["items"].size())
            assertEquals(0, call(get("$agencyInbox/unread-count"), partial)["count"].asInt())
            call(get("/api/subscriptions/requests/$id"), partial, status = 404)
            jdbc.update("update agency_client_assignments set ends_at=now() where id=?", "notice-reviewer-$second")
            assertEquals(0, call(get(agencyInbox), reviewer)["items"].size())
            assertEquals(0, call(get("$agencyInbox/unread-count"), reviewer)["count"].asInt())
            call(post("$agencyInbox/${notice["id"].asText()}/read"), reviewer, status = 404)
            assertEquals(0, call(post("$agencyInbox/read-all"), reviewer)["updated"].asInt())
            call(get("/api/subscriptions/requests/$id"), reviewer, status = 404)
            jdbc.update("update agency_client_assignments set ends_at=null where id=?", "notice-reviewer-$second")
            assertEquals(1, call(get("$agencyInbox/unread-count"), reviewer)["count"].asInt())
            call(
                post(accessPath("notice-reviewer") + "/permissions/revoke"),
                agency,
                mapOf(
                    "expectedRevision" to revisions.getValue("notice-reviewer"),
                    "permissionCodes" to listOf("admin.subscription.request"),
                ),
            )
            assertEquals(0, call(get(agencyInbox), reviewer)["items"].size())
            assertEquals(0, call(get("$agencyInbox/unread-count"), reviewer)["count"].asInt())
            call(post("$agencyInbox/${notice["id"].asText()}/read"), reviewer, status = 404)
            call(get("/api/subscriptions/requests/$id"), reviewer, status = 403)
            assertEquals(true, noticeRemainsUnread(notice["id"].asText()))
        }

        @Test fun `subscription request notification rolls back with its request and rejected retries create no duplicates`() {
            publishSelectionCatalog()
            org.springframework.transaction.support.TransactionTemplate(transactionManager).executeWithoutResult { transaction ->
                submitNotifiedRequest()
                assertEquals(1, call(get(agencyInbox), agency)["items"].size())
                transaction.setRollbackOnly()
            }
            assertEquals(0, call(get(agencyInbox), agency)["items"].size())
            assertEquals(0, call(get("/api/subscriptions/requests"), owner)["items"].size())
            val input = selectionInput(plan = "CHOICE_COMBO")
            val quote = call(post("/api/subscriptions/quote"), owner, input)
            val submitted = submitNotifiedRequest()
            call(post("/api/subscriptions/requests"), owner, input + mapOf("expectedQuote" to quote["token"].asText()), 409)
            assertEquals(listOf(submitted["id"].asText()), call(get(agencyInbox), agency)["items"].map { it["targetId"].asText() })
        }

        @Test fun `subscription request notification is hidden when its properties move to another organization`() {
            publishSelectionCatalog()
            val id = submitNotifiedRequest()["id"].asText()
            val notice = call(get(agencyInbox), agency)["items"].single()
            val statusPath = "/api/agency/organizations/$agencyId/status"
            call(put(statusPath), admin, mapOf("active" to false, "transferToAgencyId" to otherAgencyId))
            call(put(statusPath), admin, mapOf("active" to true))
            jdbc.update(
                "update auth_challenges set resend_available_at=created_at where subject_type='AGENCY' and subject_id=?",
                agencyAccountId,
            )
            agency = signIn("AGENCY", "agency@example.test")
            assertEquals(0, call(get(agencyInbox), agency)["items"].size())
            assertEquals(0, call(get("$agencyInbox/unread-count"), agency)["count"].asInt())
            call(post("$agencyInbox/${notice["id"].asText()}/read"), agency, status = 404)
            call(get("/api/subscriptions/requests/$id"), agency, status = 404)
            call(get("/api/subscriptions/requests/$id"), otherAgency, status = 404)
        }

        @Test fun `an Owner request goes through the managing Agency to the Admin who activates it with the agreed amount`() {
            publishSelectionCatalog()
            val input = selectionInput(listOf("SERVICES_STOCK"))
            val quote = call(post("/api/subscriptions/quote"), owner, input)
            call(post("/api/subscriptions/requests"), owner, input + mapOf("expectedQuote" to "stale"), 409)
            call(post("/api/subscriptions/requests"), agency, input + mapOf("expectedQuote" to quote["token"].asText()), 403)
            val submitted = call(post("/api/subscriptions/requests"), owner, input + mapOf("expectedQuote" to quote["token"].asText()), 201)
            assertEquals("PENDING_AGENCY", submitted["status"].asText())
            assertEquals(agencyId, submitted["agencyId"].asText())
            assertEquals(1300, submitted["quotedAmount"].asInt())
            assertEquals(0, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
            val again = call(post("/api/subscriptions/requests"), owner, input + mapOf("expectedQuote" to quote["token"].asText()), 409)
            assertEquals("SUBSCRIPTION_REQUEST_OPEN", again["code"].asText())
            val id = submitted["id"].asText()
            val review = mapOf("expectedRevision" to submitted["revision"].asText(), "text" to "Đã thu tiền")
            // Only the managing Agency reviews, and only a member holding the review permission.
            call(post("/api/subscriptions/requests/$id/forward"), otherAgency, review, 404)
            val care = member("request-care")
            jdbc.update(
                "insert into agency_client_assignments(id,organization_id,membership_id,accommodation_id,responsibility,assigned_by_membership_id,starts_at) values ('request-care',?,'membership-request-care',?,'CUSTOMER_CARE',(select id from agency_memberships where account_id=? and ended_at is null),now())",
                agencyId,
                hotel,
                agencyAccountId,
            )
            call(post("/api/subscriptions/requests/$id/forward"), care, review, 403)
            call(
                post("/api/subscriptions/requests/$id/activate"),
                admin,
                mapOf(
                    "expectedRevision" to submitted["revision"].asText(),
                    "agreedAmount" to 1,
                ),
                409,
            )
            assertEquals(1, call(get("/api/subscriptions/requests"), agency)["items"].size())
            assertEquals(0, call(get("/api/subscriptions/requests"), otherAgency)["items"].size())
            val forwarded = call(post("/api/subscriptions/requests/$id/forward"), agency, review)
            assertEquals("FORWARDED_TO_ADMIN", forwarded["status"].asText())
            assertEquals("Đã thu tiền", forwarded["forwardNote"].asText())
            call(post("/api/subscriptions/requests/$id/forward"), agency, review, 409)
            val withdraw = mapOf("expectedRevision" to forwarded["revision"].asText())
            assertEquals(
                "SUBSCRIPTION_REQUEST_STATE",
                call(post("/api/subscriptions/requests/$id/cancel"), owner, withdraw, 409)["code"].asText(),
            )
            val activation = mapOf("expectedRevision" to forwarded["revision"].asText(), "agreedAmount" to 1000)
            call(post("/api/subscriptions/requests/$id/activate"), agency, activation, 403)
            call(post("/api/subscriptions/requests/$id/activate"), owner, activation, 403)
            val activated = call(post("/api/subscriptions/requests/$id/activate"), admin, activation)
            assertEquals(1000, activated["agreedAmount"].asInt())
            assertEquals(listOf("SERVICES_STOCK"), activated["optionCodes"].map { it.asText() })
            assertEquals(
                "SUBSCRIPTION_REQUEST_CHANGED",
                call(post("/api/subscriptions/requests/$id/activate"), admin, activation, 409)["code"].asText(),
            )
            val history = call(get("/api/subscriptions/requests").param("status", "ACTIVATED"), owner)["items"].single()
            assertEquals(1000, history["agreedAmount"].asInt())
            assertTrue(
                "inventory.service_order.create" in
                    call(get("/api/authorization/accommodations/$hotel/me"), owner)["permissionCodes"].map { it.asText() },
            )

            // A change request replaces the current plan; the Agency can turn it down with a reason, and the Owner can withdraw.
            val change =
                selectionInput(listOf("GUEST_OPERATIONS", "SERVICES_STOCK")) +
                    mapOf(
                        "subscriptionId" to activated["id"].asText(),
                        "expectedRevision" to activated["revision"].asText(),
                    )

            fun submitChange() =
                call(
                    post("/api/subscriptions/requests"),
                    owner,
                    change + mapOf("expectedQuote" to call(post("/api/subscriptions/quote"), owner, change)["token"].asText()),
                    201,
                )
            val declined = submitChange()
            assertEquals("CHANGE", declined["operation"].asText())
            val decline = { reason: String, status: Int ->
                call(
                    post("/api/subscriptions/requests/${declined["id"].asText()}/reject"),
                    agency,
                    mapOf("expectedRevision" to declined["revision"].asText(), "text" to reason),
                    status,
                )
            }
            decline("  ", 400)
            assertEquals("Sai gói", decline("Sai gói", 200)["rejectReason"].asText())
            val withdrawn = submitChange()
            assertEquals(
                "CANCELLED",
                call(
                    post("/api/subscriptions/requests/${withdrawn["id"].asText()}/cancel"),
                    owner,
                    mapOf("expectedRevision" to withdrawn["revision"].asText()),
                )["status"].asText(),
            )
            val accepted = submitChange()
            val sent =
                call(
                    post("/api/subscriptions/requests/${accepted["id"].asText()}/forward"),
                    agency,
                    mapOf("expectedRevision" to accepted["revision"].asText()),
                )
            val changed =
                call(
                    post("/api/subscriptions/requests/${sent["id"].asText()}/activate"),
                    admin,
                    mapOf("expectedRevision" to sent["revision"].asText(), "agreedAmount" to 0),
                )
            assertEquals(activated["id"], changed["id"], "the change replaces the Owner's one subscription")
            assertEquals(setOf("GUEST_OPERATIONS", "SERVICES_STOCK"), changed["optionCodes"].map { it.asText() }.toSet())
            assertEquals(0, changed["agreedAmount"].asInt())
            assertEquals(4, call(get("/api/subscriptions/requests"), admin)["items"].size())
        }

        @Test fun `a request for a property without a managing Agency is refused instead of reaching the Admin`() {
            publishSelectionCatalog()
            jdbc.update("update accommodations set agency_id=null where id=?", hotel)
            val input = selectionInput()
            val quote = call(post("/api/subscriptions/quote"), owner, input)
            val refused = call(post("/api/subscriptions/requests"), owner, input + mapOf("expectedQuote" to quote["token"].asText()), 409)
            assertEquals("SUBSCRIPTION_AGENCY_REQUIRED", refused["code"].asText())
            assertEquals(0, jdbc.queryForObject("select count(*) from subscription_requests", Int::class.java))
        }

        @Test fun `a purchase must cover every hotel the plan allows, for the Owner's request and the Admin's save alike`() {
            publishSelectionCatalog()
            val second = secondProperty()
            val oneHotel = selectionInput(plan = "CHOICE_COMBO", options = listOf("GUEST_OPERATIONS", "SERVICES_STOCK"))
            val preview = call(post("/api/subscriptions/quote"), owner, oneHotel)
            val issue = preview["capacityViolations"].single()
            assertEquals(listOf("coverage", 1, 2), listOf(issue["resource"].asText(), issue["used"].asInt(), issue["limit"].asInt()))
            val token = mapOf("expectedQuote" to preview["token"].asText())
            val refused = call(post("/api/subscriptions/requests"), owner, oneHotel + token, 409)
            assertEquals("SUBSCRIPTION_COVERAGE_INCOMPLETE", refused["code"].asText())
            assertEquals(2, refused["params"]["limit"].asInt())
            assertEquals(
                "SUBSCRIPTION_COVERAGE_INCOMPLETE",
                call(put("/api/subscriptions/selection"), admin, oneHotel + token, 409)["code"].asText(),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from subscription_requests", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))

            val both = oneHotel + mapOf("accommodationIds" to listOf(hotel, second))
            val full = call(post("/api/subscriptions/quote"), owner, both)
            assertTrue(full["capacityViolations"].isEmpty)
            call(post("/api/subscriptions/requests"), owner, both + mapOf("expectedQuote" to full["token"].asText()), 201)
        }

        @Test fun `commercial combo drops to standalone pricing and removes unchosen grants`() {
            publishSelectionCatalog()
            val input = selectionInput(listOf("GUEST_OPERATIONS", "SERVICES_STOCK", "OPERATIONS_INSIGHTS"), "CHOICE_COMBO")
            val quote = call(post("/api/subscriptions/quote"), admin, input)
            assertEquals(1600, quote["amount"].asInt())
            val selected = call(put("/api/subscriptions/selection"), admin, input + mapOf("expectedQuote" to quote["token"].asText()))
            val next =
                selectionInput(listOf("GUEST_OPERATIONS"), "CHOICE_COMBO") +
                    mapOf("subscriptionId" to selected["id"].asText(), "expectedRevision" to selected["revision"].asText())
            val revised = call(post("/api/subscriptions/quote"), admin, next)
            assertEquals("BASE", revised["planCode"].asText())
            assertEquals(1200, revised["amount"].asInt())
            call(put("/api/subscriptions/selection"), admin, next + mapOf("expectedQuote" to revised["token"].asText()))
            val grants = call(get("/api/authorization/accommodations/$hotel/me"), owner)["permissionCodes"].map { it.asText() }
            assertFalse("inventory.service_order.create" in grants)
            assertFalse("analytic.process.monitor" in grants)
            assertTrue("inventory.service_order.read" in grants)
            assertTrue("inventory.service_order.update" in grants)
        }

        @Test fun `commercial quotes reject foreign scope duplicates fake grants and stale prices without mutation`() {
            publishSelectionCatalog()
            val input = selectionInput()
            call(post("/api/subscriptions/quote"), otherAgency, input, 404)
            call(post("/api/subscriptions/quote"), owner, selectionInput(properties = listOf(hotel, hotel)), 400)
            call(post("/api/subscriptions/quote"), owner, selectionInput(listOf("UNKNOWN")), 400)
            call(post("/api/subscriptions/quote"), owner, selectionInput(listOf("SERVICES_STOCK", "SERVICES_STOCK")), 400)
            val quote = call(post("/api/subscriptions/quote"), admin, input)
            call(
                put("/api/subscriptions/selection"),
                admin,
                input + mapOf("expectedQuote" to "fake", "amount" to 0, "permissionCodes" to listOf("einvoice.invoice.issue")),
                409,
            )
            val base = call(get("/api/subscriptions/plans"), admin).single { it["code"].asText() == "BASE" }
            call(
                put("/api/subscriptions/plans"),
                admin,
                mapOf(
                    "code" to "BASE",
                    "expectedVersionId" to base["versionId"].asText(),
                    "name" to "Updated foundation",
                    "kind" to "BASE",
                    "propertyLimit" to 1,
                    "roomLimit" to 20,
                    "staffLimit" to 5,
                    "prices" to listOf(mapOf("months" to 1, "amount" to 1500)),
                    "permissionCodes" to base["permissionCodes"].map { it.asText() },
                ),
            )
            call(put("/api/subscriptions/selection"), admin, input + mapOf("expectedQuote" to quote["token"].asText()), 409)
            assertEquals(0, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from subscription_assignment_history", Int::class.java))
        }

        @Test fun `commercial preview checks Agency individual grants and an Agency can never apply`() {
            publishSelectionCatalog()
            val input = selectionInput()
            val quote = call(post("/api/subscriptions/quote"), agency, input)
            call(put("/api/subscriptions/selection"), agency, input + mapOf("expectedQuote" to quote["token"].asText()), 403)
            jdbc.update(
                "delete from admin_account_permissions where permission_code='admin.client.update' and account_id=(select account_id from admin_account_access where agency_id=?)",
                agencyAccountId,
            )
            call(put("/api/subscriptions/selection"), agency, input + mapOf("expectedQuote" to quote["token"].asText()), 403)
            call(post("/api/subscriptions/quote"), agency, input, 403)
            assertEquals(0, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
        }

        @Test fun `commercial concurrent selections have one winner and a single audit snapshot`() {
            publishSelectionCatalog()
            val input = selectionInput()
            val quote = call(post("/api/subscriptions/quote"), admin, input)
            val payload = json.writeValueAsString(input + mapOf("expectedQuote" to quote["token"].asText()))
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val jobs =
                    (1..2).map {
                        pool.submit<Int> {
                            start.await()
                            mvc
                                .perform(
                                    put(
                                        "/api/subscriptions/selection",
                                    ).header("Authorization", "Bearer $admin").contentType(MediaType.APPLICATION_JSON).content(payload),
                                ).andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(200, 409), jobs.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                assertEquals(1, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
                assertEquals(1, jdbc.queryForObject("select count(*) from subscription_assignment_history", Int::class.java))
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `commercial shared coverage cannot be removed or taken over by a partially assigned Agency member`() {
            publishSelectionCatalog()
            val second = secondProperty()
            val input = selectionInput(listOf("GUEST_OPERATIONS", "SERVICES_STOCK"), "CHOICE_COMBO", listOf(hotel, second))
            val quote = call(post("/api/subscriptions/quote"), admin, input)
            val selected = call(put("/api/subscriptions/selection"), admin, input + mapOf("expectedQuote" to quote["token"].asText()))
            val changed = input + mapOf("subscriptionId" to selected["id"].asText(), "expectedRevision" to selected["revision"].asText())
            call(post("/api/subscriptions/quote"), owner, changed + mapOf("accommodationIds" to listOf(hotel)), 409)
            val partial = member("partial-selection", role = "CONSULTANT")
            jdbc.update(
                "insert into agency_client_assignments(id,organization_id,membership_id,accommodation_id,responsibility,assigned_by_membership_id,starts_at) values ('partial-select',?,'membership-partial-selection',?,'CUSTOMER_CARE',(select id from agency_memberships where account_id=? and ended_at is null),now())",
                agencyId,
                hotel,
                agencyAccountId,
            )
            call(post("/api/subscriptions/quote"), partial, changed, 404)
            call(get("/api/subscriptions/assignments").param("accommodationId", hotel), partial, status = 404)
            assertEquals(2, jdbc.queryForObject("select count(*) from subscription_properties", Int::class.java))
        }

        @Test fun `commercial plan gates guest creation while preserving guest history and independently enabling services`() {
            publishSelectionCatalog()
            val input = selectionInput()
            val quote = call(post("/api/subscriptions/quote"), admin, input)
            val selected = call(put("/api/subscriptions/selection"), admin, input + mapOf("expectedQuote" to quote["token"].asText()))
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id=?", hotel)
            val room = call(post("/api/property/accommodations/$hotel/rooms"), owner, roomInput(hotel, "101"), 201)["id"].asText()
            val now = java.time.Instant.now()
            val stay = "subscription-guest-stay"
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "subscription-guest", hotel, "SUB-GUEST", "Subscription Guest")
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,checked_in_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "select 'subscription-booking',id,'SUB-BOOKING','subscription-guest','DIRECT','CHECKED_IN',?,?,?," +
                    "'OWNER',owner_id,now(),now() from accommodations where id=?",
                java.sql.Timestamp.from(now.minusSeconds(60)),
                java.sql.Timestamp.from(now.plusSeconds(86400)),
                java.sql.Timestamp.from(now.minusSeconds(60)),
                hotel,
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,accommodation_id,booking_id,room_type_id,rate_plan,base_amount,room_total," +
                    "status,code,starts_at,expires_at,checked_in_at,created_at,updated_at) " +
                    "select 'BOOKING',?,id,accommodation_id,'subscription-booking',room_type_id,'DAY',0,0,'IN_HOUSE','SUBS0001',?,?,?," +
                    "now(),now() " +
                    "from rooms where id=?",
                stay,
                java.sql.Timestamp.from(now.minusSeconds(60)),
                java.sql.Timestamp.from(now.plusSeconds(86400)),
                java.sql.Timestamp.from(now.minusSeconds(60)),
                room,
            )
            val guest = guestTokens.issue(stay, hotel, now, now.plusSeconds(86400))
            assertEquals(
                "SUBSCRIPTION_FEATURE_UNAVAILABLE",
                call(get("/api/inventory/accommodations/$hotel/guest/items"), guest, status = 403)["code"].asText(),
            )
            call(get("/api/inventory/accommodations/$hotel/guest/orders"), guest)
            val order = mapOf("settlement" to "ROOM", "items" to listOf(mapOf("itemId" to "not-created", "qty" to 1)))
            assertEquals(
                "SUBSCRIPTION_FEATURE_UNAVAILABLE",
                call(post("/api/inventory/accommodations/$hotel/guest/orders"), guest, order, 403)["code"].asText(),
            )
            assertEquals(
                "SUBSCRIPTION_FEATURE_UNAVAILABLE",
                call(
                    post("/api/inventory/accommodations/$hotel/guest/orders/preview"),
                    guest,
                    mapOf("items" to order["items"]),
                    403,
                )["code"].asText(),
            )
            call(get("/api/task/accommodations/$hotel/tasks"), guest)
            val taskBody = mapOf("category" to "cleaning", "content" to "Please clean the room")
            assertEquals(
                "SUBSCRIPTION_FEATURE_UNAVAILABLE",
                call(post("/api/task/accommodations/$hotel/tasks"), guest, taskBody, 403)["code"].asText(),
            )
            val next =
                selectionInput(listOf("SERVICES_STOCK")) +
                    mapOf("subscriptionId" to selected["id"].asText(), "expectedRevision" to selected["revision"].asText())
            val revised = call(post("/api/subscriptions/quote"), admin, next)
            call(put("/api/subscriptions/selection"), admin, next + mapOf("expectedQuote" to revised["token"].asText()))
            call(get("/api/inventory/accommodations/$hotel/guest/items"), guest)
            call(post("/api/task/accommodations/$hotel/tasks"), guest, taskBody, 403)
        }

        @Test fun `capacity quantities survive request forwarding activation renewal history and usage read`() {
            publishSelectionCatalog()
            val input = selectionInput(listOf("CAPACITY_ROOMS")) + mapOf("optionQuantities" to mapOf("CAPACITY_ROOMS" to 3))
            val quote = call(post("/api/subscriptions/quote"), owner, input)
            assertEquals(295000, quote["amount"].asInt())
            assertEquals(50, quote["roomLimit"].asInt())
            assertEquals(3, quote["lines"].last()["quantity"].asInt())
            val request = call(post("/api/subscriptions/requests"), owner, input + mapOf("expectedQuote" to quote["token"].asText()), 201)
            assertEquals(
                3,
                jdbc.queryForObject(
                    "select quantity from subscription_request_options where request_id=? and option_code='CAPACITY_ROOMS'",
                    Int::class.java,
                    request["id"].asText(),
                ),
            )
            val forwarded =
                call(
                    post("/api/subscriptions/requests/${request["id"].asText()}/forward"),
                    agency,
                    mapOf("expectedRevision" to request["revision"].asText()),
                )
            val activated =
                call(
                    post("/api/subscriptions/requests/${request["id"].asText()}/activate"),
                    admin,
                    mapOf("expectedRevision" to forwarded["revision"].asText(), "agreedAmount" to 148000),
                )
            assertEquals(3, activated["optionQuantities"]["CAPACITY_ROOMS"].asInt())
            assertEquals(50, activated["effectiveRoomLimit"].asInt())
            assertEquals(
                3,
                jdbc.queryForObject(
                    "select quantity from subscription_selected_options where subscription_id=? and option_code='CAPACITY_ROOMS'",
                    Int::class.java,
                    activated["id"].asText(),
                ),
            )
            assertEquals(
                3,
                jdbc.queryForObject(
                    "select (snapshot->'optionQuantities'->>'CAPACITY_ROOMS')::integer from subscription_assignment_history where snapshot->>'revision'=?",
                    Int::class.java,
                    activated["revision"].asText(),
                ),
            )
            val current = input + mapOf("subscriptionId" to activated["id"].asText(), "expectedRevision" to activated["revision"].asText())
            val renewal = call(post("/api/subscriptions/quote"), owner, current)
            assertTrue(renewal["replacedPlan"].isNull)
            assertEquals(activated["expiresAt"], renewal["startsAt"])
            val changed = call(post("/api/subscriptions/quote"), owner, current + mapOf("optionQuantities" to mapOf("CAPACITY_ROOMS" to 2)))
            assertFalse(changed["replacedPlan"].isNull)
            assertNotEquals(renewal["token"], changed["token"])
            val read = call(get("/api/subscriptions/assignments").param("usageAccommodationIds", hotel), owner)
            assertEquals(hotel, read["usage"].first()["accommodationId"].asText())
            assertEquals(3, read["subscriptions"].first()["optionQuantities"]["CAPACITY_ROOMS"].asInt())
            val capacity = call(get("/api/subscriptions/plans"), admin).single { it["code"].asText() == "CAPACITY_ROOMS" }
            call(
                put("/api/subscriptions/plans"),
                admin,
                mapOf(
                    "code" to "CAPACITY_ROOMS",
                    "expectedVersionId" to capacity["versionId"].asText(),
                    "name" to capacity["name"].asText(),
                    "kind" to "CAPACITY",
                    "propertyLimit" to 0,
                    "roomLimit" to 10,
                    "staffLimit" to 0,
                    "prices" to listOf(mapOf("months" to 1, "amount" to 59000)),
                    "permissionCodes" to emptyList<String>(),
                ),
            )
            assertEquals(178000, call(post("/api/subscriptions/quote"), owner, current)["amount"].asInt())
            assertEquals(148000, call(get("/api/subscriptions/assignments"), owner).single()["agreedAmount"].asInt())
        }

        @Test fun `commercial extension limits are returned and unsafe downgrades do not change coverage`() {
            publishSelectionCatalog()
            call(
                put("/api/subscriptions/plans"),
                admin,
                mapOf(
                    "code" to "EXTRA_PROPERTY",
                    "name" to "Capacity fixture",
                    "kind" to "CAPACITY",
                    "propertyLimit" to 1,
                    "roomLimit" to 5,
                    "staffLimit" to 2,
                    "prices" to listOf(mapOf("months" to 1, "amount" to 100)),
                    "permissionCodes" to emptyList<String>(),
                ),
            )
            val second = secondProperty()
            val input = selectionInput(listOf("EXTRA_PROPERTY"), properties = listOf(hotel, second))
            val quote = call(post("/api/subscriptions/quote"), admin, input)
            assertEquals(1100, quote["amount"].asInt())
            val selected = call(put("/api/subscriptions/selection"), admin, input + mapOf("expectedQuote" to quote["token"].asText()))
            assertEquals(2, selected["effectivePropertyLimit"].asInt())
            assertEquals(25, selected["effectiveRoomLimit"].asInt())
            assertEquals(7, selected["effectiveStaffLimit"].asInt())
            val current = call(get("/api/subscriptions/assignments"), owner).single()
            assertEquals(25, current["effectiveRoomLimit"].asInt())
            val downgrade =
                selectionInput(properties = listOf(hotel, second)) +
                    mapOf("subscriptionId" to selected["id"].asText(), "expectedRevision" to selected["revision"].asText())
            val preview = call(post("/api/subscriptions/quote"), owner, downgrade)
            assertEquals("properties", preview["capacityViolations"].first()["resource"].asText())
            assertEquals(
                "SUBSCRIPTION_CAPACITY_EXCEEDED",
                call(
                    put("/api/subscriptions/selection"),
                    admin,
                    downgrade + mapOf("expectedQuote" to preview["token"].asText()),
                    409,
                )["code"].asText(),
            )
            val assigned =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf(
                        "months" to 1,
                        "subscriptionId" to selected["id"].asText(),
                        "expectedRevision" to selected["revision"].asText(),
                        "planCode" to "ENTERPRISE",
                        "accommodationIds" to listOf(hotel, second),
                        "contractPropertyLimit" to 2,
                        "contractRoomLimit" to 100,
                        "contractStaffLimit" to 50,
                    ),
                )
            assertEquals("ENTERPRISE", assigned["planCode"].asText())
            assertEquals(selected["id"], assigned["id"])
            assertFalse(assigned["configured"].asBoolean())
            assertTrue(
                java.time.Instant
                    .parse(assigned["startsAt"].asText())
                    .isBefore(java.time.Instant.parse(selected["expiresAt"].asText())),
            )
        }

        @Test fun `Admin replaces a trial with an Enterprise contract in the same Owner slot`() {
            val fresh =
                call(
                    post("/api/property/accommodations"),
                    agency,
                    customer("CONTRACT", "contract@example.test"),
                    201,
                )["id"].asText()
            val trial = call(get("/api/subscriptions/assignments").param("accommodationId", fresh), agency).single()
            val assigned =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf(
                        "months" to 3,
                        "subscriptionId" to trial["id"].asText(),
                        "expectedRevision" to trial["revision"].asText(),
                        "planCode" to "ENTERPRISE",
                        "accommodationIds" to listOf(fresh),
                        "contractPropertyLimit" to 5,
                        "contractRoomLimit" to 200,
                        "contractStaffLimit" to 100,
                    ),
                )
            assertEquals(trial["id"], assigned["id"])
            assertEquals("ENTERPRISE", assigned["planCode"].asText())
            assertFalse(assigned["configured"].asBoolean())
            assertTrue(
                java.time.Instant
                    .parse(assigned["startsAt"].asText())
                    .isBefore(java.time.Instant.parse(trial["expiresAt"].asText())),
            )
        }

        @Test fun `paid renewal survives automatic coverage but an intervening assignment still conflicts`() {
            val current =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf("months" to 1, "planCode" to "BUSINESS", "accommodationIds" to listOf(hotel)),
                )

            fun request(seen: JsonNode): Pair<String, String> {
                val components =
                    call(get("/api/subscriptions/plans"), owner)
                        .single {
                            it["code"].asText() == "BUSINESS"
                        }["componentCodes"]
                        .map { it.asText() }
                val input =
                    selectionInput(components, "BUSINESS", seen["accommodationIds"].map { it.asText() }) +
                        mapOf("subscriptionId" to seen["id"].asText(), "expectedRevision" to seen["revision"].asText())
                val quote = call(post("/api/subscriptions/quote"), owner, input)
                val submitted =
                    call(post("/api/subscriptions/requests"), owner, input + mapOf("expectedQuote" to quote["token"].asText()), 201)
                val id = submitted["id"].asText()
                val forwarded =
                    call(
                        post("/api/subscriptions/requests/$id/forward"),
                        agency,
                        mapOf("expectedRevision" to submitted["revision"].asText()),
                    )
                return id to forwarded["revision"].asText()
            }
            val (id, revision) = request(current)
            val second = secondProperty()
            val activated =
                call(
                    post("/api/subscriptions/requests/$id/activate"),
                    admin,
                    mapOf("expectedRevision" to revision, "agreedAmount" to 1000),
                )
            assertEquals(setOf(hotel, second), activated["accommodationIds"].map { it.asText() }.toSet())
            assertEquals(current["expiresAt"], activated["startsAt"])
            val (conflictId, conflictRevision) = request(activated)
            // A same-plan assignment is still a real commercial change.
            call(
                put("/api/subscriptions/assignments"),
                admin,
                mapOf(
                    "months" to 1,
                    "subscriptionId" to activated["id"].asText(),
                    "expectedRevision" to activated["revision"].asText(),
                    "planCode" to "BUSINESS",
                    "accommodationIds" to listOf(hotel),
                ),
            )
            // Automatic coverage after that assignment must not hide the conflicting commercial write.
            call(
                post("/api/property/accommodations"),
                agency,
                mapOf(
                    "accommodation" to mapOf("name" to "Third", "code" to "THIRD", "type" to "hotel"),
                    "ownerId" to activated["ownerId"].asText(),
                ),
                201,
            )
            assertEquals(
                "SUBSCRIPTION_CHANGED",
                call(
                    post("/api/subscriptions/requests/$conflictId/activate"),
                    admin,
                    mapOf("expectedRevision" to conflictRevision, "agreedAmount" to 1000),
                    409,
                )["code"].asText(),
            )
            assertEquals(
                "FORWARDED_TO_ADMIN",
                call(get("/api/subscriptions/requests"), admin)["items"]
                    .first {
                        it["id"].asText() ==
                            conflictId
                    }["status"]
                    .asText(),
            )
        }

        @Test fun `changing to a smaller plan locks the deselected hotel at activation`() {
            publishSelectionCatalog()
            val second = secondProperty()
            val current =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf("months" to 1, "planCode" to "BUSINESS", "accommodationIds" to listOf(hotel, second)),
                )
            val input =
                selectionInput(properties = listOf(hotel)) +
                    mapOf("subscriptionId" to current["id"].asText(), "expectedRevision" to current["revision"].asText())
            val quote = call(post("/api/subscriptions/quote"), owner, input)
            val submitted = call(post("/api/subscriptions/requests"), owner, input + mapOf("expectedQuote" to quote["token"].asText()), 201)
            val id = submitted["id"].asText()
            val forwarded =
                call(
                    post("/api/subscriptions/requests/$id/forward"),
                    agency,
                    mapOf("expectedRevision" to submitted["revision"].asText()),
                )
            call(get("/api/property/accommodations/$second/rooms"), owner)
            val activated =
                call(
                    post("/api/subscriptions/requests/$id/activate"),
                    admin,
                    mapOf("expectedRevision" to forwarded["revision"].asText(), "agreedAmount" to 1000),
                )
            assertEquals(listOf(hotel), activated["accommodationIds"].map { it.asText() })
            assertEquals(
                "SUBSCRIPTION_REQUIRED",
                call(get("/api/property/accommodations/$second/rooms"), owner, status = 403)["code"].asText(),
            )
            call(get("/api/property/accommodations/$hotel/rooms"), owner)
        }

        private fun secondProperty(code: String = "SECOND"): String {
            val ownerId = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, hotel)!!
            val created =
                call(
                    post("/api/property/accommodations"),
                    agency,
                    mapOf(
                        "accommodation" to mapOf("name" to "Second", "code" to code, "type" to "hotel"),
                        "ownerId" to ownerId,
                    ),
                    201,
                )["id"].asText()
            // seed removed this suite's Owner trial and its ledger entry, so this hotel started a new one; remove it too.
            dropTrial()
            return created
        }

        private fun capacityPlan(
            rooms: Int = 1,
            staff: Int = 1,
            previous: JsonNode? = null,
            code: String = "CAPACITY_TEST",
        ): JsonNode =
            call(
                put("/api/subscriptions/plans"),
                admin,
                mapOf(
                    "code" to code,
                    "name" to "Capacity test",
                    "description" to "Integration fixture",
                    "propertyLimit" to 2,
                    "roomLimit" to rooms,
                    "staffLimit" to staff,
                    "expectedVersionId" to previous?.get("versionId")?.asText(),
                    "available" to true,
                    "prices" to listOf(mapOf("months" to 1, "amount" to 1000)),
                    "permissionCodes" to call(get("/api/subscriptions/entitlements"), admin).map { it["code"].asText() },
                ),
            )

        private fun cover(vararg hotels: String): JsonNode =
            call(
                put("/api/subscriptions/assignments"),
                admin,
                mapOf(
                    "months" to 1,
                    "planCode" to "CAPACITY_TEST",
                    "accommodationIds" to hotels.toList(),
                ),
            )

        private fun roomInput(
            property: String,
            code: String,
        ): Map<String, Any> {
            val base = "/api/property/accommodations/$property"
            val floor = call(post("$base/floors"), owner, mapOf("code" to "F$code", "name" to "Floor $code"), 201)
            val type =
                call(
                    post("$base/room-types"),
                    owner,
                    mapOf(
                        "code" to "T$code",
                        "name" to "Type $code",
                        "standardAdult" to 1,
                        "standardChildren" to 0,
                        "maxAdult" to 2,
                        "maxChildren" to 0,
                    ),
                    201,
                )
            val ready = call(get("$base/room-statuses"), owner)["items"].single { it["code"].asText() == "READY" }
            return mapOf(
                "code" to code,
                "floorId" to floor["id"].asText(),
                "roomTypeId" to type["id"].asText(),
                "roomStatusId" to ready["id"].asText(),
            )
        }

        private fun staffInput(email: String) =
            mapOf(
                "email" to email,
                "name" to "Capacity Staff",
                "password" to password,
                "roleCode" to "housekeeper",
            )

        @Test fun `subscription limits aggregate rooms across properties and guard room reactivation`() {
            val second = secondProperty()
            capacityPlan()
            cover(hotel, second)
            val firstInput = roomInput(hotel, "101")
            val secondInput = roomInput(second, "201")
            val first = call(post("/api/property/accommodations/$hotel/rooms"), owner, firstInput, 201)
            val failed = call(post("/api/property/accommodations/$second/rooms"), owner, secondInput, 409)
            assertEquals("SUBSCRIPTION_CAPACITY_EXCEEDED", failed["code"].asText())
            assertEquals(0, call(get("/api/property/accommodations/$second/rooms"), owner)["items"].size())
            call(delete("/api/property/accommodations/$hotel/rooms/${first["id"].asText()}"), owner)
            call(post("/api/property/accommodations/$second/rooms"), owner, secondInput, 201)
            call(post("/api/property/accommodations/$hotel/rooms/${first["id"].asText()}/activate"), owner, status = 409)
            assertFalse(call(get("/api/property/accommodations/$hotel/rooms/${first["id"].asText()}"), owner)["isActive"].asBoolean())
        }

        @Test fun `subscription staff limit rolls back credentials and guards reactivation across properties`() {
            val second = secondProperty()
            capacityPlan()
            cover(hotel, second)
            val first = call(post("/api/staff/accommodations/$hotel/staff"), owner, staffInput("capacity-one@example.test"), 201)
            val secondBody = staffInput("capacity-two@example.test")
            call(post("/api/staff/accommodations/$second/staff"), owner, secondBody, 409)
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from accommodation_staffs where email='capacity-two@example.test'", Int::class.java),
            )
            call(put("/api/staff/accommodations/$hotel/staff/${first["id"].asText()}/status"), owner, mapOf("active" to false))
            call(post("/api/staff/accommodations/$second/staff"), owner, secondBody, 201)
            call(put("/api/staff/accommodations/$hotel/staff/${first["id"].asText()}/status"), owner, mapOf("active" to true), 409)
            assertFalse(
                jdbc.queryForObject("select is_active from accommodation_staffs where id=?", Boolean::class.java, first["id"].asText())!!,
            )
        }

        @Test fun `edited plan limits apply immediately to existing subscriptions without blocking reductions`() {
            val initial = capacityPlan(rooms = 3)
            cover(hotel)
            val firstBody = roomInput(hotel, "101")
            val nextBody = roomInput(hotel, "102")
            call(post("/api/property/accommodations/$hotel/rooms"), owner, firstBody, 201)
            val second = call(post("/api/property/accommodations/$hotel/rooms"), owner, nextBody, 201)
            capacityPlan(rooms = 1, previous = initial)
            call(post("/api/property/accommodations/$hotel/rooms"), owner, nextBody + mapOf("code" to "103"), 409)
            call(delete("/api/property/accommodations/$hotel/rooms/${second["id"].asText()}"), owner)
            assertEquals(1, call(get("/api/property/accommodations/$hotel/rooms"), owner)["items"].size())
        }

        @Test fun `concurrent room creation in different properties cannot oversubscribe a shared plan`() {
            val second = secondProperty()
            capacityPlan()
            cover(hotel, second)
            val commands = listOf(hotel to roomInput(hotel, "101"), second to roomInput(second, "201"))
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            val go = java.util.concurrent.CountDownLatch(1)
            val ready = java.util.concurrent.CountDownLatch(2)
            try {
                val futures =
                    commands.map { (property, input) ->
                        pool.submit<Int> {
                            ready.countDown()
                            go.await()
                            mvc
                                .perform(
                                    post("/api/property/accommodations/$property/rooms")
                                        .header("Authorization", "Bearer $owner")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(json.writeValueAsString(input)),
                                ).andReturn()
                                .response.status
                        }
                    }
                assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS))
                go.countDown()
                assertEquals(listOf(201, 409), futures.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                assertEquals(
                    1,
                    call(get("/api/property/accommodations/$hotel/rooms"), owner)["items"].size() +
                        call(get("/api/property/accommodations/$second/rooms"), owner)["items"].size(),
                )
            } finally {
                go.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `removing property coverage denies operations without restoring permissions`() {
            val second = secondProperty()
            capacityPlan()
            val assigned = cover(hotel, second)
            val firstRoom = roomInput(hotel, "101")
            val secondRoom = roomInput(second, "201")
            call(
                put("/api/subscriptions/assignments"),
                admin,
                mapOf(
                    "months" to 1,
                    "subscriptionId" to assigned["id"].asText(),
                    "expectedRevision" to assigned["revision"].asText(),
                    "planCode" to "CAPACITY_TEST",
                    "accommodationIds" to listOf(second),
                ),
            )
            call(post("/api/property/accommodations/$hotel/rooms"), owner, firstRoom, 403)
            call(post("/api/property/accommodations/$second/rooms"), owner, secondRoom, 201)
        }

        @Test fun `concurrent staff creation across properties admits only remaining shared capacity`() {
            val second = secondProperty()
            capacityPlan()
            cover(hotel, second)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            val go = java.util.concurrent.CountDownLatch(1)
            val ready = java.util.concurrent.CountDownLatch(2)
            try {
                val futures =
                    listOf(hotel, second).mapIndexed { index, property ->
                        pool.submit<Int> {
                            ready.countDown()
                            go.await()
                            mvc
                                .perform(
                                    post("/api/staff/accommodations/$property/staff")
                                        .header("Authorization", "Bearer $owner")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(json.writeValueAsString(staffInput("race-$index@example.test"))),
                                ).andReturn()
                                .response.status
                        }
                    }
                assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS))
                go.countDown()
                assertEquals(listOf(201, 409), futures.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                assertEquals(
                    1,
                    jdbc.queryForObject(
                        "select count(*) from accommodation_staffs where accommodation_id in (?,?)",
                        Int::class.java,
                        hotel,
                        second,
                    ),
                )
                assertEquals(
                    1,
                    jdbc.queryForObject(
                        "select count(*) from auth_staff_credentials where accommodation_id in (?,?)",
                        Int::class.java,
                        hotel,
                        second,
                    ),
                )
            } finally {
                go.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `PMS room import rolls back the whole batch on capacity excess and permits idempotent sync`() {
            capacityPlan()
            cover(hotel)
            roomInput(hotel, "101")
            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id=?", hotel)
            val base = "/api/property/accommodations/$hotel/pms-sync/rooms"
            val first = mapOf("code" to "101", "name" to "101", "type" to "T101", "floor" to "2", "status" to "READY")
            val second = first + mapOf("code" to "102", "name" to "102")
            val before = jdbc.queryForObject("select count(*) from floors where accommodation_id=?", Int::class.java, hotel)
            call(post(base), owner, mapOf("items" to listOf(first, second)), 409)
            assertEquals(0, jdbc.queryForObject("select count(*) from rooms where accommodation_id=?", Int::class.java, hotel))
            assertEquals(before, jdbc.queryForObject("select count(*) from floors where accommodation_id=?", Int::class.java, hotel))
            assertEquals(1, call(post(base), owner, mapOf("items" to listOf(first)))["created"].asInt())
            assertEquals(1, call(post(base), owner, mapOf("items" to listOf(first)))["unchanged"].asInt())
        }

        @Test fun `plan downgrade and concurrent room growth use one capacity snapshot`() {
            capacityPlan(rooms = 3, staff = 3, code = "EXISTING_PLAN")
            val existing =
                call(
                    put("/api/subscriptions/assignments"),
                    admin,
                    mapOf("months" to 1, "planCode" to "EXISTING_PLAN", "accommodationIds" to listOf(hotel)),
                )
            val first = roomInput(hotel, "101")
            val next = roomInput(hotel, "102")
            call(post("/api/property/accommodations/$hotel/rooms"), owner, first, 201)
            capacityPlan()
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            val go = java.util.concurrent.CountDownLatch(1)
            val ready = java.util.concurrent.CountDownLatch(2)
            try {
                val requests =
                    listOf(
                        Triple(
                            put("/api/subscriptions/assignments"),
                            admin,
                            mapOf(
                                "months" to 1,
                                "subscriptionId" to existing["id"].asText(),
                                "expectedRevision" to existing["revision"].asText(),
                                "planCode" to "CAPACITY_TEST",
                                "accommodationIds" to listOf(hotel),
                            ),
                        ),
                        Triple(post("/api/property/accommodations/$hotel/rooms"), owner, next),
                    )
                val futures =
                    requests.map { (request, token, body) ->
                        pool.submit<Int> {
                            ready.countDown()
                            go.await()
                            mvc
                                .perform(
                                    request
                                        .header("Authorization", "Bearer $token")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(json.writeValueAsString(body)),
                                ).andReturn()
                                .response.status
                        }
                    }
                assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS))
                go.countDown()
                val statuses = futures.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }
                assertTrue(statuses == listOf(200, 409) || statuses == listOf(409, 201))
                val assigned = call(get("/api/subscriptions/assignments"), admin).single()
                val count = call(get("/api/property/accommodations/$hotel/rooms"), owner)["items"].size()
                assertEquals(if (assigned["planCode"].asText() == "CAPACITY_TEST") 1 else 2, count)
            } finally {
                go.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `concurrent permission updates allow only one expected revision`() {
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val tasks =
                    listOf("admin.client.read", "admin.ticket.read").map { code ->
                        pool.submit<Int> {
                            start.await()
                            mvc
                                .perform(
                                    post(
                                        accessPath() + "/permissions/revoke",
                                    ).header("Authorization", "Bearer $admin").contentType(MediaType.APPLICATION_JSON).content(
                                        json.writeValueAsString(
                                            mapOf("expectedRevision" to 0, "permissionCodes" to listOf(code)),
                                        ),
                                    ),
                                ).andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(200, 409), tasks.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                assertEquals(1, call(get(accessPath() + "/changes"), admin)["items"].size())
            } finally {
                pool.shutdownNow()
            }
        }

        private val chat = "/api/communication/agency"

        private fun chatInput(
            key: String,
            text: String = "Trao đổi nội bộ",
        ) = mapOf("clientMessageId" to key, "body" to text)

        @Test fun `Agency stream publishes committed messages and edits and rechecks revoked membership`() {
            val token = member("stream-reader")
            val events = java.util.concurrent.ConcurrentLinkedQueue<String>()
            val closed =
                java.util.concurrent.atomic
                    .AtomicBoolean(false)
            var onClose: (() -> Unit)? = null
            val sink =
                object : com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSink {
                    override fun send(event: com.diid.stayflow.communication.application.result.CommunicationStreamEvent) {
                        events.add(event.channelId)
                    }

                    override fun close() {
                        closed.set(true)
                        onClose?.invoke()
                    }

                    override fun onClose(action: () -> Unit) {
                        onClose = action
                    }
                }

            fun awaitEvents(count: Int) {
                val deadline =
                    System.nanoTime() +
                        java.util.concurrent.TimeUnit.SECONDS
                            .toNanos(5)
                while (events.size < count && System.nanoTime() < deadline) Thread.sleep(10)
                assertTrue(events.size >= count, "Committed update must reach the active stream")
            }
            try {
                chatStreams.execute(token, sink)
                assertEquals(listOf("agency:$agencyId"), events.toList())
                val sent = call(post("$chat/messages"), agency, chatInput("stream-message"))
                awaitEvents(2)
                val count = events.size
                call(
                    patch("$chat/messages/" + sent["id"].asText()),
                    agency,
                    mapOf("body" to "Updated stream message", "expectedUpdatedAt" to sent["updatedAt"].asText()),
                )
                awaitEvents(count + 1)
                assertTrue(events.all { it == "agency:$agencyId" })
                call(post("/api/agency/workspace/members/membership-stream-reader/end"), agency, status = 204)
                chatSubscribers.refreshAll()
                assertTrue(closed.get())
            } finally {
                sink.close()
            }
        }

        @Test fun `Agency chat isolates organizations actors and immutable sender identity`() {
            val colleague = member("chat-care")
            val sent = call(post("$chat/messages"), colleague, chatInput("first"))
            assertEquals("membership-chat-care", sent["senderMembershipId"].asText())
            val page = call(get(chat), agency)
            assertEquals(agencyId, page["organizationId"].asText())
            assertEquals(listOf(sent["id"].asText()), page["items"].map { it["id"].asText() })
            assertEquals(0, call(get(chat), otherAgency)["items"].size())
            call(get(chat).param("beforeId", sent["id"].asText()), otherAgency, status = 404)
            call(post("$chat/read"), otherAgency, mapOf("messageId" to sent["id"].asText()), 404)
            listOf(admin, owner).forEach { call(get(chat), it, status = 403) }
            call(get(chat), status = 401)
            call(get(chat).param("limit", "0"), agency, status = 400)
        }

        @Test fun `Agency chat validates mentions and grants independently and revokes access immediately`() {
            val colleague = member("chat-grants")
            call(post("$chat/messages"), agency, chatInput("mention") + mapOf("mentionedMembershipIds" to listOf("membership-chat-grants")))
            val foreign =
                jdbc.queryForObject(
                    "select id from agency_memberships where account_id=?",
                    String::class.java,
                    otherAgencyAccountId,
                )!!
            assertEquals(
                "COMMUNICATION_MENTION_UNAVAILABLE",
                call(
                    post("$chat/messages"),
                    agency,
                    chatInput("foreign") + mapOf("mentionedMembershipIds" to listOf(foreign)),
                    400,
                )["code"].asText(),
            )
            jdbc.update(
                "delete from admin_account_permissions where account_id=(select account_id from admin_account_access where agency_id=?) and permission_code='admin.communication.send'",
                "chat-grants",
            )
            val page = call(get(chat), colleague)
            call(post("$chat/read"), colleague, mapOf("messageId" to page["items"][0]["id"].asText()))
            call(post("$chat/messages"), colleague, chatInput("no-send"), 403)
            jdbc.update(
                "delete from admin_account_permissions where account_id=(select account_id from admin_account_access where agency_id=?) and permission_code='admin.communication.read'",
                "chat-grants",
            )
            call(get(chat), colleague, status = 403)
            call(
                post("$chat/messages"),
                agency,
                chatInput("revoked-mention") + mapOf("mentionedMembershipIds" to listOf("membership-chat-grants")),
                400,
            )
            jdbc.update("update agency_memberships set ended_at=now() where id='membership-chat-grants'")
            call(get(chat), colleague, status = 401)
        }

        @Test fun `Agency chat replay survives edits but rejects a different payload and stale edits`() {
            val colleague = member("chat-edit")
            val sent = call(post("$chat/messages"), agency, chatInput("edit"))
            val path = "$chat/messages/" + sent["id"].asText()
            val edit = mapOf("body" to "Đã cập nhật", "expectedUpdatedAt" to sent["updatedAt"].asText())
            call(patch(path), colleague, edit, 403)
            val changed = call(patch(path), agency, edit)
            assertEquals("Đã cập nhật", changed["body"].asText())
            call(patch(path), agency, edit, 409)
            val replay = call(post("$chat/messages"), agency, chatInput("edit"))
            assertEquals(changed, replay)
            call(post("$chat/messages"), agency, chatInput("edit", "different"), 409)
            call(post("$chat/messages"), agency, chatInput("empty", "  "), 400)
            call(post("$chat/messages"), agency, chatInput("long", "x".repeat(10001)), 400)
            assertEquals(1, jdbc.queryForObject("select count(*) from communication_agency_messages", Int::class.java))
        }

        @Test fun `Agency chat pages and read watermarks never skip or regress on older reads`() {
            val colleague = member("chat-reader")
            val ids = (1..4).map { call(post("$chat/messages"), agency, chatInput("page-$it"))["id"].asText() }
            call(post("$chat/messages"), colleague, chatInput("my-own"))
            val first = call(get(chat).param("limit", "2"), colleague)
            assertEquals(4, first["unreadCount"].asInt())
            val next = call(get(chat).param("limit", "2").param("beforeId", first["nextBeforeId"].asText()), colleague)
            assertEquals(ids.subList(1, 3), next["items"].map { it["id"].asText() })
            call(post("$chat/read"), colleague, mapOf("messageId" to ids[2]))
            call(post("$chat/read"), colleague, mapOf("messageId" to ids[0]))
            assertEquals(1, call(get(chat), colleague)["unreadCount"].asInt())
        }

        @Test fun `Agency chat media is real content scoped on every download and invalid uploads leave no rows`() {
            val file = png()
            val request =
                org.springframework.mock.web.MockMultipartFile(
                    "message",
                    "message.json",
                    "application/json",
                    json.writeValueAsBytes(chatInput("photo", "Ảnh đối chiếu")),
                )
            val sent = call(multipart("$chat/messages").file(request).file(file), agency)
            val attachment = sent["attachments"][0]
            val path = "$chat/messages/${sent["id"].asText()}/attachments/${attachment["id"].asText()}"
            val result = mvc.perform(get(path).header("Authorization", "Bearer $agency")).andReturn().response
            assertEquals(200, result.status)
            assertArrayEquals(file.bytes, result.contentAsByteArray)
            assertTrue(result.getHeader("Cache-Control")!!.contains("no-store"))
            // Safari plays chat video by byte ranges only.
            val part = mvc.perform(get(path).header("Authorization", "Bearer $agency").header("Range", "bytes=1-3")).andReturn().response
            assertEquals(206, part.status)
            assertEquals("bytes 1-3/${file.bytes.size}", part.getHeader("Content-Range"))
            assertArrayEquals(file.bytes.copyOfRange(1, 4), part.contentAsByteArray)
            call(get(path), otherAgency, status = 404)
            call(get(path), admin, status = 403)
            val replay = call(multipart("$chat/messages").file(request).file(file), agency)
            assertEquals(sent, replay)
            val wrong =
                org.springframework.mock.web
                    .MockMultipartFile("files", "bad.png", "image/png", "invalid".toByteArray())
            val badRequest =
                org.springframework.mock.web.MockMultipartFile(
                    "message",
                    "message.json",
                    "application/json",
                    json.writeValueAsBytes(chatInput("bad-photo")),
                )
            val mediaPath = supportMediaRoot.resolve("conversation")
            val countBefore =
                java.nio.file.Files.walk(mediaPath).use { paths ->
                    paths
                        .filter {
                            java.nio.file.Files
                                .isRegularFile(it)
                        }.count()
                }
            call(multipart("$chat/messages").file(badRequest).file(png()).file(wrong), agency, status = 400)
            val countAfter =
                java.nio.file.Files.walk(mediaPath).use { paths ->
                    paths
                        .filter {
                            java.nio.file.Files
                                .isRegularFile(it)
                        }.count()
                }
            assertEquals(countBefore, countAfter)
            assertEquals(1, jdbc.queryForObject("select count(*) from communication_agency_attachments", Int::class.java))
            jdbc.update("update agency_organizations set is_active=false where id=?", agencyId)
            call(get(path), agency, status = 401)
        }

        @Test fun `Agency chat concurrent retries persist one message and one unread item`() {
            val reader = member("chat-concurrent-reader")
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            val gate = java.util.concurrent.CountDownLatch(1)
            try {
                val futures =
                    (1..2).map {
                        pool.submit<JsonNode> {
                            gate.await()
                            call(post("$chat/messages"), agency, chatInput("same-client-key"))
                        }
                    }
                gate.countDown()
                val results = futures.map { it.get(15, java.util.concurrent.TimeUnit.SECONDS) }
                assertEquals(results[0], results[1])
                assertEquals(1, jdbc.queryForObject("select count(*) from communication_agency_messages", Int::class.java))
                assertEquals(1, call(get(chat), reader)["unreadCount"].asInt())
            } finally {
                pool.shutdownNow()
            }
        }
    }
