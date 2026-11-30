package com.diid.stayflow.authorization

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.SingleConnectionDataSource
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.sql.DriverManager
import java.time.LocalDate
import java.time.ZoneId
import java.util.Base64
import java.util.UUID

/**
 * The Apple review demo tenant that V0_1_3 seeds, read through the real HTTP stack exactly as the reviewer signs in:
 * owner password, then the deployment's fixed code. Runs on its own schema because the migration itself is the fixture.
 */
@SpringBootTest(
    properties = [
        "authentication.otp.account.email=Apple.StayFlow@gmail.com",
        "authentication.otp.account.type=fixed",
        "authentication.otp.account.code=" + AppleReviewDemoTenantPostgresIntegrationTest.FIXED_CODE,
    ],
)
@Import(CapturedVerificationEmail.Adapters::class)
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class AppleReviewDemoTenantPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
    ) {
        companion object {
            /** Any six digits prove the mechanism; production's code lives only in its environment file. */
            const val FIXED_CODE = "246810"
            private const val HOTEL = "stayflow-demo-hotel"
            private const val OWNER_EMAIL = "apple.stayflow@gmail.com"

            /** The development seed password, which the demo owner reuses. */
            private const val PASSWORD = "DevStaff-2026!"
            private const val OTHER_EMAIL = "other.owner@example.test"
            private val schema = "demo_tenant_" + UUID.randomUUID().toString().replace("-", "")

            @Volatile private var signedOwner: String? = null

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                val url = System.getenv("AUTH_TEST_DATABASE_URL")
                val user = System.getenv("AUTH_TEST_DATABASE_USERNAME")
                val password = System.getenv("AUTH_TEST_DATABASE_PASSWORD")
                DriverManager.getConnection(url, user, password).use { c ->
                    c.createStatement().use { it.execute("CREATE SCHEMA $schema") }
                }
                val scopedUrl = url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema"
                Flyway
                    .configure()
                    .dataSource(scopedUrl, user, password)
                    .schemas(schema)
                    .defaultSchema(schema)
                    .load()
                    .migrate()
                // A real customer beside the demo tenant: its owner signs in as before and its records stay out of reach.
                val hash = requireNotNull(Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8().encode(PASSWORD))
                DriverManager.getConnection(scopedUrl, user, password).use { c ->
                    c.autoCommit = false
                    val jdbc = JdbcTemplate(SingleConnectionDataSource(c, true))
                    c
                        .prepareStatement(
                            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                                "values ('other-owner','$OTHER_EMAIL',?,'Other',true,now(),now())",
                        ).use {
                            it.setString(1, LoginIdentityFixture.forEmail(jdbc, OTHER_EMAIL, hash))
                            it.executeUpdate()
                        }
                    c.createStatement().use { s ->
                        s.executeUpdate(
                            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                                "values ('other-hotel','other-owner','Other','OTHER','hotel','active','EXTERNAL',now(),now())",
                        )
                        s.executeUpdate(
                            "insert into requests(id,accommodation_id,category,content,status,origin,created_at,updated_at) " +
                                "values ('other-task','other-hotel','maintenance','Other','escalated_to_reception','manual',now(),now())",
                        )
                        s.executeUpdate(
                            "insert into communication_channels(id,accommodation_id,name,sort_order,is_active,created_at,updated_at) " +
                                "values ('other-channel','other-hotel','Other',1,true,now(),now())",
                        )
                    }
                    com.diid.stayflow.subscription.SubscribedPropertyFixture
                        .assignExisting(jdbc)
                    c.commit()
                }
                registry.add("spring.datasource.url") { scopedUrl }
                registry.add("spring.datasource.username") { user }
                registry.add("spring.datasource.password") { password }
                registry.add("spring.flyway.schemas") { schema }
                registry.add("spring.flyway.default-schema") { schema }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                registry.add("einvoice.data-protection.key-id") { "test-1" }
                registry.add("einvoice.data-protection.key") { Base64.getEncoder().encodeToString(ByteArray(32) { 9 }) }
            }
        }

        @Test fun `demo owner signs in with the fixed code and every main screen reads the seeded demo hotel`() {
            val token = ownerToken()
            val today = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"))
            val yesterday = today.minusDays(1)

            assertEquals(listOf(HOTEL), call(get("/api/property/accommodations"), token)["items"].map { it["id"].asText() })
            val dashboard = call(get("/api/reporting/accommodations/$HOTEL/dashboard"), token)
            assertEquals(5, dashboard["rooms"]["total"].asInt())

            val rooms = call(get("/api/property/accommodations/$HOTEL/rooms"), token)["items"]
            assertEquals(listOf("101", "102", "103", "104", "105"), rooms.map { it["code"].asText() }.sorted())
            val chart = call(get("/api/booking/accommodations/$HOTEL/tape-chart?from=$today&to=${today.plusDays(6)}"), token)
            assertEquals(5, chart["rooms"].size())
            assertTrue(chart["rooms"].all { it["segments"].isEmpty })
            // No booking is seeded: guest names need the runtime encryption key, so the reviewer creates them in the app.
            assertEquals(0, call(get("/api/booking/accommodations/$HOTEL/bookings"), token)["items"].size())

            val tasks = call(get("/api/task/accommodations/$HOTEL/tasks?status=open"), token)["items"]
            assertEquals(
                listOf("stayflow-demo-task-shower", "stayflow-demo-task-towels"),
                tasks.map { it["id"].asText() }.sorted(),
            )
            assertTrue(tasks.all { it["status"].asText() == "escalated_to_reception" })
            val activities = call(get("/api/task/accommodations/$HOTEL/tasks/stayflow-demo-task-shower/activities"), token)["items"]
            assertEquals(listOf("created", "escalated", "reminded"), activities.map { it["action"].asText() }.sorted())

            val channels = call(get("/api/communication/accommodations/$HOTEL/channels"), token)["items"]
            assertEquals(3, channels.size())
            val desk = channels.single { it["id"].asText() == "stayflow-demo-channel-desk" }
            assertEquals(2, desk["messageCount"].asInt())
            val messages = call(get("/api/communication/accommodations/$HOTEL/channels/stayflow-demo-channel-desk/messages"), token)
            assertEquals(listOf("stayflow-demo-message-1", "stayflow-demo-message-2"), messages.map { it["id"].asText() }.sorted())

            val range = "from=$yesterday&to=$today"
            val cash = call(get("/api/finance/accommodations/$HOTEL/cash-entries?$range"), token)["items"]
            assertEquals(listOf("stayflow-demo-cash-electricity"), cash.map { it["id"].asText() })
            assertEquals(1850000, call(get("/api/finance/accommodations/$HOTEL/cash-entries/summary?$range"), token)["totalOut"].asLong())
            // The seeded fingerprint is the one the API computes: replaying the same line returns it instead of a duplicate.
            val replay =
                call(
                    post("/api/finance/accommodations/$HOTEL/cash-entries").header("Idempotency-Key", "stayflow-demo-cash-electricity"),
                    token,
                    mapOf(
                        "direction" to "OUT",
                        "group" to "UTILITY",
                        "amount" to 1850000,
                        "method" to "BANK_TRANSFER",
                        "note" to "Thanh toán tiền điện",
                        "taskId" to null,
                    ),
                    201,
                )
            assertEquals("stayflow-demo-cash-electricity", replay["id"].asText())

            val items = call(get("/api/inventory/accommodations/$HOTEL/items"), token)["items"]
            assertEquals(
                mapOf("stayflow-demo-item-coke" to 24, "stayflow-demo-item-water" to 48),
                items.associate {
                    it["id"].asText() to
                        it["stock"].asInt()
                },
            )
            val documents = call(get("/api/inventory/accommodations/$HOTEL/documents"), token)["items"]
            assertEquals(listOf("POSTED"), documents.map { it["status"].asText() })
            val receipt = call(get("/api/inventory/accommodations/$HOTEL/documents/stayflow-demo-receipt"), token)
            assertEquals(468000, receipt["total"].asLong())
            assertEquals(2, receipt["lines"].size())
            assertEquals(2, call(get("/api/inventory/accommodations/$HOTEL/movements"), token)["items"].size())
        }

        @Test fun `demo owner reaches no other hotel, demo staff cannot sign in and other accounts keep emailed codes`() {
            val token = ownerToken()
            listOf(
                "/api/reporting/accommodations/other-hotel/dashboard",
                "/api/property/accommodations/other-hotel/rooms",
                "/api/booking/accommodations/other-hotel/bookings",
                "/api/finance/accommodations/other-hotel/cash-entries",
                "/api/inventory/accommodations/other-hotel/items",
            ).forEach { assertEquals(404, status(get(it), token), it) }
            assertEquals(403, status(get("/api/task/accommodations/other-hotel/tasks"), token))
            assertEquals(403, status(get("/api/communication/accommodations/other-hotel/channels"), token))
            // Another hotel's ids are unknown inside the demo hotel.
            assertEquals(404, status(get("/api/task/accommodations/$HOTEL/tasks/other-task"), token))
            assertEquals(404, status(get("/api/communication/accommodations/$HOTEL/channels/other-channel/messages"), token))

            // Demo staff exist for assignment and history only; their credential matches no password.
            val staff = mapOf("type" to "STAFF", "email" to "khoa.nguyen@demo.diid.vn", "password" to PASSWORD, "accommodationId" to HOTEL)
            assertEquals(401, status(post("/api/authentication/otp/request"), null, staff))

            // The fixed code belongs to the configured e-mail only: another owner still signs in with an e-mailed code.
            val other = signIn("OWNER", OTHER_EMAIL, null) { mail.code(OTHER_EMAIL) }
            assertEquals(listOf("other-hotel"), call(get("/api/property/accommodations"), other)["items"].map { it["id"].asText() })
        }

        /** One sign-in per class: a second code request inside the resend cooldown is refused, fixed code or not. */
        private fun ownerToken() = signedOwner ?: signIn("OWNER", OWNER_EMAIL, null) { FIXED_CODE }.also { signedOwner = it }

        private fun signIn(
            type: String,
            email: String,
            scope: String?,
            code: () -> String,
        ): String {
            val credentials = mapOf("type" to type, "email" to email, "password" to PASSWORD, "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
            return call(post("/api/authentication/otp/verify"), null, mapOf("challengeId" to challenge, "code" to code()))["accessToken"]
                .asText()
        }

        private fun status(
            request: MockHttpServletRequestBuilder,
            token: String?,
            body: Any? = null,
        ): Int = perform(request, token, body).status

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String?,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            val response = perform(request, token, body)
            assertEquals(expected, response.status, "$request: ${response.contentAsString}")
            return json.readTree(response.contentAsString)
        }

        private fun perform(
            request: MockHttpServletRequestBuilder,
            token: String?,
            body: Any?,
        ) = mvc
            .perform(
                request.apply {
                    if (token != null) header("Authorization", "Bearer $token")
                    if (body != null) contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
                },
            ).andReturn()
            .response
    }
