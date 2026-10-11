package com.diid.stayflow.billing

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.guest.GuestFixtures
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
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
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.nio.file.Files
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Cross-context money, transaction and tenant boundaries need the real ledger, not mocked ports. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(NativeFolioAdjustmentPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class NativeFolioAdjustmentPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val mail: CapturedVerificationEmail,
    ) {
        companion object {
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private const val BOOKING = "/api/booking/accommodations/hotel-a"
            private const val BILLING = "/api/billing/accommodations/hotel-a"
            private const val INVOICES = "/api/einvoice/accommodations/hotel-a/invoices"
            private val media = Files.createTempDirectory("native-adjustment-media-")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { key(1) }
                registry.add("authentication.guest-access-key") { key(2) }
                registry.add("reservation.guest-access-key") { key(2) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { key(3) }
                registry.add("guest.data-protection.key-id") { "test-1" }
                registry.add("guest.data-protection.key") { key(4) }
                registry.add("guest.identity-hash-key") { key(5) }
                registry.add("task.media.root") { media.toString() }
            }

            @JvmStatic @AfterAll
            fun removeOwnedMedia() {
                Files.walk(media).use { paths -> paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists) }
            }

            private fun key(value: Int) = Base64.getEncoder().encodeToString(ByteArray(32) { value.toByte() })
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun nativeAdjustmentClock(): Clock = Clock.fixed(START, ZoneOffset.UTC)
        }

        private lateinit var owner: String
        private lateinit var otherOwner: String

        @BeforeEach fun seed() {
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (suffix in listOf("a", "b")) {
                val hotel = "hotel-$suffix"
                val email = "owner-$suffix@example.test"
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?,?,?,?,true,now(),now())",
                    "owner-$suffix",
                    email,
                    LoginIdentityFixture.forEmail(jdbc, email, hash),
                    "Owner $suffix",
                )
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active','StayFlow',now(),now())",
                    hotel,
                    "owner-$suffix",
                    hotel,
                    hotel,
                )
                jdbc.update(
                    "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values (?,?,'F1','Floor 1',now(),now())",
                    "floor-$hotel",
                    hotel,
                )
                for (status in listOf("READY", "OCCUPIED", "DIRTY", "MAINTENANCE")) {
                    jdbc.update(
                        "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values (?,?,?,?,now(),now())",
                        "$status-$hotel",
                        hotel,
                        status,
                        status,
                    )
                }
                jdbc.update(
                    "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                        "created_at,updated_at) values (?,?,'STD','Standard',1,0,2,1,now(),now())",
                    "type-$hotel",
                    hotel,
                )
                jdbc.update(
                    "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour," +
                        "price_overnight,created_at,updated_at) values (?,?,?,500000,100000,50000,300000,now(),now())",
                    "rate-$hotel",
                    hotel,
                    "type-$hotel",
                )
                for (code in if (suffix == "a") listOf("101", "102", "103") else listOf("201")) {
                    jdbc.update(
                        "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                            "values (?,?,?,?,?,?,now(),now())",
                        "r$code",
                        hotel,
                        code,
                        "type-$hotel",
                        "floor-$hotel",
                        "READY-$hotel",
                    )
                }
                GuestFixtures.insert(jdbc, "guest-$hotel", hotel, "G-$hotel", "Guest $hotel", phone = "0909999999")
                policy(hotel, "stay.check_in_out", """{"checkIn":"10:00","checkOut":"10:00"}""")
                policy(hotel, "finance.cash_shift_mode", """{"mode":"DAILY","businessDayClosesAt":"06:00"}""")
            }
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("owner-a@example.test")
            otherOwner = login("owner-b@example.test")
        }

        @Test fun `a standalone folio accepts one audited VAT adjustment without requiring a booking or moving money`() {
            policy("hotel-a", "tax.vat", """{"enabled":true,"percent":8}""")
            val room = receive()
            val before = read(room)
            val adjusted = adjust(room, -10_000, "shared-correction")
            assertEquals(before["folio"]["total"].asLong() - 10_800, adjusted["total"].asLong())
            val line = adjusted["charges"].single { it["type"].asText() == "ADJUSTMENT" }
            assertEquals(-800L, line["vatAmount"].asLong())
            assertEquals(8, line["vatPercent"].asInt())
            assertEquals("FOLIO_ADJUSTMENT", line["refType"].asText())
            assertEquals(line["id"], line["refId"])
            assertTrue(adjusted["bookingId"].isNull)
            assertEquals(0, count("bookings"))
            assertEquals(0, count("payments"))
            assertEquals(0, count("cash_entries"))
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from hotel_audit_events where action_code='billing.folio.adjusted'", Int::class.java),
            )
            assertEquals(1, count("billing_adjustment_requests"))
            assertEquals(adjusted, adjust(room, -10_000, "shared-correction"))
            assertEquals(1, count("billing_adjustment_requests"))
            val second = adjust(room, -5_000, "another-correction")
            assertEquals(adjusted["total"].asLong() - 5_400, second["total"].asLong())
            assertEquals(
                2,
                second["charges"]
                    .filter { it["type"].asText() == "ADJUSTMENT" }
                    .map { it["refId"].asText() }
                    .toSet()
                    .size,
            )
        }

        @Test fun `concurrent native adjustment retries create a single document and audit record`() {
            val room = receive()
            val results = race(4) { adjust(room, -5_000, "race-adjustment") }
            assertEquals(
                1,
                results
                    .map { result ->
                        result["charges"].single { it["type"].asText() == "ADJUSTMENT" }["id"].asText()
                    }.toSet()
                    .size,
            )
            assertEquals(1, count("billing_adjustment_requests"))
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from hotel_audit_events where action_code='billing.folio.adjusted'", Int::class.java),
            )
        }

        @Test fun `an adjustment retry key cannot change account amount or reason`() {
            val room = receive()
            val other = receive("r102")
            adjust(room, -5_000, "intent")
            val original = read(room)
            assertEquals("BILLING_IDEMPOTENCY_CONFLICT", adjust(room, -6_000, "intent", 409)["code"].asText())
            assertEquals("BILLING_IDEMPOTENCY_CONFLICT", adjust(other, -5_000, "intent", 409)["code"].asText())
            val changed =
                call(
                    post(path(room)).header("Idempotency-Key", "intent"),
                    owner,
                    mapOf("amount" to -5_000, "reason" to "Changed reason"),
                    409,
                )
            assertEquals("BILLING_IDEMPOTENCY_CONFLICT", changed["code"].asText())
            assertEquals(original, read(room))
            assertEquals(1, count("billing_adjustment_requests"))
        }

        @Test fun `an issued invoice keeps its captured sources while a new correction posts once to the open folio`() {
            val a = receive()
            receive("r102", a.folio)
            val invoice = issue(a)
            val original = read(a)
            val adjusted = adjust(a, 1_000, "after-invoice")
            assertEquals(original["folio"]["total"].asLong() + 1_000, adjusted["total"].asLong())
            val oldChargeIds = original["folio"]["charges"].map { it["id"].asText() }.toSet()
            assertEquals(1, adjusted["charges"].count { it["id"].asText() !in oldChargeIds })
            assertEquals(adjusted, adjust(a, 1_000, "after-invoice"))
            assertEquals(1, count("billing_adjustment_requests"))
            assertEquals(invoice, call(get("$INVOICES/${invoice["id"].asText()}"), owner))
        }

        @Test fun `audit failure rolls back the correction and key so the exact request can be retried`() {
            val room = receive()
            val original = read(room)
            jdbc.execute(
                "alter table hotel_audit_events add constraint native_adjust_audit check (action_code <> 'billing.folio.adjusted')",
            )
            try {
                adjust(room, -5_000, "retry-after-rollback", 409)
                assertEquals(original, read(room))
                assertEquals(0, count("billing_adjustment_requests"))
            } finally {
                jdbc.execute("alter table hotel_audit_events drop constraint native_adjust_audit")
            }
            adjust(room, -5_000, "retry-after-rollback")
            assertEquals(1, count("billing_adjustment_requests"))
        }

        @Test fun `adjustment routes enforce tenant identity strict input and finite room reduction without writes`() {
            val room = receive()
            val original = read(room)
            call(
                post(path(room)).header("Idempotency-Key", "foreign-actor"),
                otherOwner,
                mapOf("amount" to -1, "reason" to "Goodwill"),
                404,
            )
            call(post(path(room)), owner, mapOf("amount" to -1, "reason" to "Goodwill"), 400)
            call(
                post(path(room)).header("Idempotency-Key", "unknown-field"),
                owner,
                mapOf("amount" to -1, "reason" to "Goodwill", "bookingId" to "fake"),
                400,
            )
            call(post(path(room)).header("Idempotency-Key", "no-reason"), owner, mapOf("amount" to -1), 400)
            assertEquals("BILLING_ADJUSTMENT_NOT_ALLOWED", adjust(room, Long.MIN_VALUE, "overflow", 409)["code"].asText())
            assertEquals(original, read(room))
            assertEquals(0, count("billing_adjustment_requests"))
        }

        private fun path(room: Stay) = "$BILLING/folios/${room.folio}/adjustments"

        private fun adjust(
            room: Stay,
            amount: Long,
            key: String,
            status: Int = 201,
        ) = call(
            post(path(room)).header("Idempotency-Key", key),
            owner,
            mapOf("amount" to amount, "reason" to "Goodwill", "reservationId" to room.id),
            status,
        )

        private fun count(table: String) = jdbc.queryForObject("select count(*) from $table", Int::class.java)!!

        private fun issue(room: Stay): JsonNode {
            val created = call(post(INVOICES), owner, mapOf("folioId" to room.folio, "buyerName" to "Buyer"), 201)
            val id = created["id"].asText()
            val exported = mvc.perform(get("$INVOICES/$id/export").header("Authorization", "Bearer $owner")).andReturn().response
            assertEquals(200, exported.status)
            val issued =
                call(
                    post("$INVOICES/$id/manual-issued"),
                    owner,
                    mapOf("serial" to "1C26TYY", "invoiceNo" to "21"),
                )
            assertEquals("ISSUED", issued["status"].asText())
            return issued
        }

        private data class Stay(
            val id: String,
            val folio: String,
            val guest: String,
        )

        private fun receive(
            room: String = "r101",
            shared: String? = null,
            key: String = "receive-$room",
            token: String = owner,
            hotel: String = "hotel-a",
        ): Stay {
            val received =
                call(
                    post("/api/booking/accommodations/$hotel/reservations/walk-in").header("Idempotency-Key", key),
                    token,
                    reception(room) + listOfNotNull(shared?.let { "sharedFolioId" to it }).toMap(),
                    201,
                )
            return Stay(
                received["reservation"]["id"].asText(),
                received["folioId"].asText(),
                received["guestCredential"]["accessToken"].asText(),
            )
        }

        private fun reception(room: String): Map<String, Any?> =
            mapOf(
                "roomId" to room,
                "checkOut" to START.plus(Duration.ofDays(1)).toString(),
                "people" to
                    listOf(
                        mapOf(
                            "fullName" to "Nguyen Van Khach",
                            "dateOfBirth" to "1990-01-02",
                            "nationality" to "VN",
                            "documentNumber" to "012345678${room.removePrefix("r")}",
                            "gender" to "female",
                            "ageGroup" to "ADULT",
                            "address" to "12 Tran Phu, Da Nang",
                        ),
                    ),
            )

        private fun read(room: Stay) = call(get("$BILLING/reservations/${room.id}/folio"), owner)["folios"].single()

        private fun policy(
            hotel: String,
            key: String,
            value: String,
        ) {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values (?,?,?,cast(? as jsonb),now(),now())",
                "$hotel-$key",
                hotel,
                key,
                value,
            )
        }

        private fun response(
            request: MockHttpServletRequestBuilder,
            token: String?,
            body: Any? = null,
        ): Pair<Int, JsonNode> {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val result = mvc.perform(request).andReturn().response
            return result.status to if (result.contentAsString.isBlank()) json.createObjectNode() else json.readTree(result.contentAsString)
        }

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String?,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            val (status, result) = response(request, token, body)
            // Do not print response snapshots: reception/login responses contain live credentials.
            assertEquals(expected, status, "Unexpected HTTP status; error code=${result.path("code").asText()}")
            return result
        }

        private fun login(
            email: String,
            type: String = "OWNER",
        ): String {
            val challenge =
                call(
                    post("/api/authentication/otp/request"),
                    null,
                    mapOf(
                        "type" to type,
                        "email" to email,
                        "password" to "correct-password-123",
                        "accommodationId" to "hotel-a".takeIf { type == "STAFF" },
                    ),
                )["challengeId"].asText()
            val token =
                call(
                    post("/api/authentication/otp/verify"),
                    null,
                    mapOf("challengeId" to challenge, "code" to mail.code(email)),
                )["accessToken"].asText()
            startFixtureDuty(mvc, json, token)
            return token
        }

        private fun <T> race(
            size: Int,
            operation: (Int) -> T,
        ): List<T> {
            val ready = CountDownLatch(size)
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(size)
            return try {
                val jobs =
                    (0 until size).map { index ->
                        executor.submit<T> {
                            ready.countDown()
                            check(start.await(20, TimeUnit.SECONDS))
                            operation(index)
                        }
                    }
                assertTrue(ready.await(20, TimeUnit.SECONDS))
                start.countDown()
                jobs.map { it.get(30, TimeUnit.SECONDS) }
            } finally {
                start.countDown()
                executor.shutdownNow()
            }
        }
    }
