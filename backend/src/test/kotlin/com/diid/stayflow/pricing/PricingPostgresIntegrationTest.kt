package com.diid.stayflow.pricing

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.pricing.application.command.RedeemVoucherCommand
import com.diid.stayflow.pricing.application.command.ReleaseVoucherCommand
import com.diid.stayflow.pricing.application.port.inbound.QuoteEarlyCheckInUseCase
import com.diid.stayflow.pricing.application.port.inbound.QuoteLateCheckOutUseCase
import com.diid.stayflow.pricing.application.port.inbound.QuoteStayUseCase
import com.diid.stayflow.pricing.application.port.inbound.RedeemVoucherUseCase
import com.diid.stayflow.pricing.application.port.inbound.ReleaseVoucherUseCase
import com.diid.stayflow.pricing.application.query.QuoteEarlyCheckInQuery
import com.diid.stayflow.pricing.application.query.QuoteLateCheckOutQuery
import com.diid.stayflow.pricing.application.query.QuoteStayQuery
import com.diid.stayflow.pricing.application.query.StayRoomQuery
import com.diid.stayflow.pricing.application.result.PricingOperationException
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest
@AutoConfigureMockMvc
@Import(PricingPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class PricingPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val transactions: PlatformTransactionManager,
        private val quoteStay: QuoteStayUseCase,
        private val redeem: RedeemVoucherUseCase,
        private val release: ReleaseVoucherUseCase,
        private val earlyCheckIn: QuoteEarlyCheckInUseCase,
        private val lateCheckOut: QuoteLateCheckOutUseCase,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("guest.data-protection.key-id") { "test-1" }
                registry.add("guest.data-protection.key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(4)
                }
                registry.add("guest.identity-hash-key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(5)
                }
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

        class TestClock : Clock() {
            var now: Instant = Instant.parse("2026-09-20T03:00:00Z")

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun pricingTestClock() = TestClock()
        }

        private lateinit var owner: String
        private lateinit var staff: String
        private lateinit var clerk: String
        private val base = "/api/pricing/accommodations/hotel-a"
        private val checkIn = Instant.parse("2026-10-01T07:00:00Z")

        @BeforeEach fun seed() {
            clock.now = Instant.parse("2026-09-20T03:00:00Z")
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf("owner-a", "owner-b")) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?,?,?,?,true,now(),now())",
                    id,
                    "$id@example.test",
                    LoginIdentityFixture.forEmail(jdbc, "$id@example.test", hash),
                    id,
                )
            }
            for ((id, ownerId) in listOf("hotel-a" to "owner-a", "hotel-b" to "owner-b")) {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active','StayFlow',now(),now())",
                    id,
                    ownerId,
                    id,
                    id,
                )
            }
            for (member in listOf("staff", "clerk")) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes,permission_codes," +
                        "created_at,updated_at) values (?,'hotel-a',?,?,true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
                    member,
                    "$member@example.test",
                    member,
                )
                jdbc.update(
                    "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) " +
                        "values (?,'hotel-a',?,now(),now())",
                    member,
                    LoginIdentityFixture.forStaff(jdbc, member, hash),
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) " +
                        "values (?,'hotel-a',0,now(),now())",
                    member,
                )
            }
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) " +
                    "select 'staff','hotel-a',code from authorization_permissions where staff_assignable=true",
            )
            for ((scope, type) in listOf("hotel-a" to "type-a", "hotel-a" to "type-a2", "hotel-b" to "type-b")) {
                jdbc.update(
                    "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                        "created_at,updated_at) values (?,?,?,?,1,0,2,0,now(),now())",
                    type,
                    scope,
                    type.uppercase(),
                    "Type $type",
                )
            }
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "guest-a", "hotel-a", "G-1", "Guest A")
            for (booking in listOf("booking-1", "booking-2")) {
                jdbc.update(
                    "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                        "created_by_actor_type,created_by_actor_id,created_at,updated_at) values " +
                        "(?,'hotel-a',?,'guest-a','DIRECT','CONFIRMED',now(),now() + interval '1 day','OWNER','owner-a',now(),now())",
                    booking,
                    booking.uppercase(),
                )
            }
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            staff = login("STAFF", "staff@example.test", "hotel-a")
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
        }

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String? = owner,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) {
                request
                    .contentType(
                        MediaType.APPLICATION_JSON,
                    ).content(if (body is String) body.toByteArray() else json.writeValueAsBytes(body))
            }
            val response = mvc.perform(request).andReturn().response
            assertEquals(expected, response.status, "$request: ${response.contentAsString}")
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun login(
            type: String,
            email: String,
            scope: String?,
        ): String {
            val credentials = mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
            val signed = call(post("/api/authentication/otp/verify"), null, mapOf("challengeId" to challenge, "code" to mail.code(email)))
            val accessToken = signed["accessToken"].asText()
            startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }

        private fun rate(
            roomTypeId: String,
            day: Long,
        ) = call(
            put("$base/room-type-rates/$roomTypeId"),
            body = mapOf("priceDay" to day, "priceFirstHour" to 100_000, "priceExtraHour" to 50_000, "priceOvernight" to 300_000),
        )

        private fun voucher(body: Map<String, Any?>) = call(post("$base/vouchers"), body = body, expected = 201)

        private fun failure(
            code: String,
            block: () -> Unit,
        ): PricingOperationException = assertThrows(PricingOperationException::class.java, block).also { assertEquals(code, it.code) }

        private fun inTransaction(block: () -> Unit) = TransactionTemplate(transactions).executeWithoutResult { block() }

        private fun usedCount(code: String) = jdbc.queryForObject("select used_count from vouchers where code = ?", Int::class.java, code)

        @ParameterizedTest
        @ValueSource(
            strings = [
                "",
                "booking.booking.read",
                "booking.stay.check_in",
                "billing.folio.read",
                "booking.stay.check_in,billing.folio.read",
            ],
        )
        fun `price preview retains booking readers and independently requires both reception and financial read`(grants: String) {
            rate("type-a", 500_000)
            val permissions = grants.split(',').filter { it.isNotBlank() }
            previewPermissions(*permissions.toTypedArray())
            val allowed =
                "booking.booking.read" in permissions ||
                    permissions.containsAll(listOf("booking.stay.check_in", "billing.folio.read"))
            val before = quoteReadEffects()
            val response = call(post("$base/quotes"), clerk, previewBody(), if (allowed) 200 else 403)
            if (allowed) {
                assertEquals(500_000L, response["rooms"].single()["roomTotal"].asLong())
                assertEquals(500_000L, response["total"].asLong())
            } else {
                assertEquals("PRICING_FORBIDDEN", response["code"].asText())
                // A missing rate/type must not replace the permission denial or reveal catalog facts.
                val hidden =
                    call(
                        post("$base/quotes"),
                        clerk,
                        previewBody() + ("rooms" to listOf(mapOf("roomTypeId" to "unavailable"))),
                        403,
                    )
                assertEquals("PRICING_FORBIDDEN", hidden["code"].asText())
            }
            assertEquals(before, quoteReadEffects())
        }

        @Test fun `independent reception price preview preserves tenant boundaries before looking up room prices`() {
            previewPermissions("booking.stay.check_in", "billing.folio.read")
            val denied =
                call(
                    post("/api/pricing/accommodations/hotel-b/quotes"),
                    clerk,
                    previewBody() + ("rooms" to listOf(mapOf("roomTypeId" to "type-b"))),
                    404,
                )
            assertEquals("PRICING_NOT_FOUND", denied["code"].asText())
        }

        @Test fun `independent reception preview requires a live shift while legacy booking reads retain their read access`() {
            rate("type-a", 500_000)
            previewPermissions("booking.stay.check_in", "billing.folio.read")
            jdbc.update("update staff_work_shifts set ended_at=? where staff_id='clerk' and ended_at is null", Timestamp.from(clock.now))
            assertEquals("WORK_SHIFT_REQUIRED", call(post("$base/quotes"), clerk, previewBody(), 403)["code"].asText())
            previewPermissions("booking.booking.read")
            assertEquals(500_000L, call(post("$base/quotes"), clerk, previewBody())["total"].asLong())
        }

        @Test fun `independent reception price preview has no booking or monetary side effects and no quote for an external PMS`() {
            rate("type-a", 500_000)
            previewPermissions("booking.stay.check_in", "billing.folio.read")
            val before = quoteReadEffects()
            assertEquals(500_000L, call(post("$base/quotes"), clerk, previewBody())["total"].asLong())
            // T11: an external PMS prices its own stays, so StayFlow quotes none of them.
            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id='hotel-a'")
            assertEquals("PRICING_PMS_MODE_EXTERNAL", call(post("$base/quotes"), clerk, previewBody(), 409)["code"].asText())
            assertEquals(before, quoteReadEffects())
        }

        private fun previewPermissions(vararg permissions: String) {
            jdbc.update("delete from authorization_staff_permissions where staff_id='clerk' and accommodation_id='hotel-a'")
            permissions.forEach { permission ->
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('clerk','hotel-a',?)",
                    permission,
                )
            }
            jdbc.update("update authorization_staff_access set revision=revision+1 where staff_id='clerk' and accommodation_id='hotel-a'")
        }

        private fun previewBody(): Map<String, Any?> =
            mapOf(
                "checkIn" to checkIn.toString(),
                "checkOut" to checkIn.plus(Duration.ofDays(1)).toString(),
                "rooms" to listOf(mapOf("roomTypeId" to "type-a", "ratePlan" to "DAY")),
            )

        private fun quoteReadEffects() =
            listOf("bookings", "reservations", "payments", "folio_charges", "voucher_redemptions").associateWith { table ->
                jdbc.queryForObject("select count(*) from $table", Long::class.java)
            }

        @Test fun `every endpoint authenticates authorizes and stays inside its accommodation`() {
            call(get("$base/room-type-rates"), null, expected = 401)
            for ((method, path) in listOf(get("$base/room-type-rates") to "", get("$base/seasons") to "", get("$base/vouchers") to "")) {
                assertEquals("PRICING_FORBIDDEN", call(method, clerk, expected = 403)["code"].asText(), path)
            }
            assertEquals(
                "PRICING_FORBIDDEN",
                call(
                    post("$base/quotes"),
                    clerk,
                    mapOf(
                        "checkIn" to "$checkIn",
                        "checkOut" to "${checkIn.plusSeconds(3600)}",
                        "rooms" to listOf(mapOf("roomTypeId" to "type-a")),
                    ),
                    403,
                )["code"].asText(),
            )
            assertEquals(
                "PRICING_NOT_FOUND",
                call(get("/api/pricing/accommodations/hotel-b/room-type-rates"), expected = 404)["code"].asText(),
            )
            assertEquals(
                "PRICING_NOT_FOUND",
                call(get("/api/pricing/accommodations/hotel-b/vouchers"), staff, expected = 404)["code"].asText(),
            )
            assertEquals(2, call(get("$base/room-type-rates"), staff)["items"].size())
        }

        @Test fun `room type rates list every type and PUT upserts only this accommodation's types`() {
            val empty = call(get("$base/room-type-rates"))["items"]
            assertEquals(listOf("type-a", "type-a2"), empty.map { it["roomTypeId"].asText() }.sorted())
            assertTrue(empty.all { it["rate"].isNull })
            assertEquals(500_000, rate("type-a", 500_000)["rate"]["priceDay"].asLong())
            assertEquals(600_000, rate("type-a", 600_000)["rate"]["priceDay"].asLong())
            assertEquals(1, jdbc.queryForObject("select count(*) from room_type_rates", Int::class.java))
            val listed = call(get("$base/room-type-rates"))["items"].first { it["roomTypeId"].asText() == "type-a" }
            assertEquals("TYPE-A", listed["roomTypeCode"].asText())
            assertEquals(600_000, listed["rate"]["priceDay"].asLong())
            val body = mapOf("priceDay" to 1, "priceFirstHour" to 1, "priceExtraHour" to 1, "priceOvernight" to 1)
            assertEquals("PRICING_NOT_FOUND", call(put("$base/room-type-rates/type-b"), body = body, expected = 404)["code"].asText())
            val fraction = call(put("$base/room-type-rates/type-a"), body = body + ("priceDay" to 1.5), expected = 400)
            assertEquals("priceDay", fraction["params"]["field"].asText())
            assertEquals(
                "extra",
                call(put("$base/room-type-rates/type-a"), body = body + ("extra" to 1), expected = 400)["params"]["field"].asText(),
            )
            assertEquals(
                "priceDay",
                call(put("$base/room-type-rates/type-a"), body = body + ("priceDay" to -1), expected = 400)["params"]["field"].asText(),
            )
        }

        @Test fun `seasons page filter patch and hard delete`() {
            val ids =
                listOf("2026-10-01" to "Autumn", "2026-12-20" to "Christmas", "2026-11-01" to "November").map { (from, name) ->
                    call(
                        post("$base/seasons"),
                        body =
                            mapOf(
                                "name" to name,
                                "roomTypeId" to "type-a",
                                "fromDate" to from,
                                "toDate" to "2026-12-31",
                                "deltaPct" to 10,
                            ),
                        expected = 201,
                    )["id"].asText()
                }
            val first = call(get("$base/seasons?size=2"))
            assertEquals(listOf("Autumn", "November"), first["items"].map { it["name"].asText() })
            assertTrue(first["hasNext"].asBoolean())
            assertFalse(call(get("$base/seasons?page=1&size=2"))["hasNext"].asBoolean())
            val cleared = call(patch("$base/seasons/${ids[0]}"), body = mapOf("roomTypeId" to null, "isActive" to false))
            assertTrue(cleared["roomTypeId"].isNull)
            assertFalse(cleared["isActive"].asBoolean())
            assertEquals("Autumn", cleared["name"].asText())
            assertEquals(2, call(get("$base/seasons?active=true"))["items"].size())
            assertEquals(
                "name",
                call(patch("$base/seasons/${ids[1]}"), body = mapOf("name" to null), expected = 400)["params"]["field"].asText(),
            )
            assertEquals(
                "toDate",
                call(patch("$base/seasons/${ids[1]}"), body = mapOf("toDate" to "2026-12-01"), expected = 400)["params"]["field"].asText(),
            )
            val foreign =
                mapOf(
                    "name" to "X1",
                    "roomTypeId" to "type-b",
                    "fromDate" to "2026-10-01",
                    "toDate" to "2026-10-02",
                    "deltaPct" to 5,
                )
            assertEquals("roomTypeId", call(post("$base/seasons"), body = foreign, expected = 404)["params"]["field"].asText())
            val wide = foreign + ("roomTypeId" to "type-a") + ("deltaPct" to 501)
            assertEquals("deltaPct", call(post("$base/seasons"), body = wide, expected = 400)["params"]["field"].asText())
            assertEquals(ids[2], call(delete("$base/seasons/${ids[2]}"))["id"].asText())
            call(delete("$base/seasons/${ids[2]}"), expected = 404)
            call(get("/api/pricing/accommodations/hotel-b/seasons"), expected = 404)
        }

        @Test fun `vouchers keep unique codes generate yearly codes and guard edits by version`() {
            val summer = voucher(mapOf("code" to " summer ", "type" to "PERCENT", "value" to 10))
            assertEquals("SUMMER", summer["code"].asText())
            assertEquals(0, summer["version"].asLong())
            assertEquals(0, summer["usedCount"].asInt())
            val taken = call(post("$base/vouchers"), body = mapOf("code" to "Summer", "type" to "FIXED", "value" to 1), expected = 409)
            assertEquals("PRICING_VOUCHER_CODE_TAKEN", taken["code"].asText())
            assertEquals("V26-0001", voucher(mapOf("type" to "FIXED", "value" to 50_000))["code"].asText())
            assertEquals("V26-0002", voucher(mapOf("type" to "FIXED", "value" to 50_000, "isActive" to false))["code"].asText())
            assertEquals(
                "value",
                call(post("$base/vouchers"), body = mapOf("type" to "PERCENT", "value" to 101), expected = 400)["params"]["field"].asText(),
            )
            assertEquals(
                "type",
                call(post("$base/vouchers"), body = mapOf("type" to "GIFT", "value" to 1), expected = 400)["params"]["field"].asText(),
            )

            val id = summer["id"].asText()
            val edited = call(patch("$base/vouchers/$id"), body = mapOf("version" to 0, "value" to 15, "validTo" to "2026-12-31T16:59:59Z"))
            assertEquals(1, edited["version"].asLong())
            assertEquals(15, edited["value"].asLong())
            val stale = call(patch("$base/vouchers/$id"), body = mapOf("version" to 0, "value" to 20), expected = 409)
            assertEquals("PRICING_STALE_VERSION", stale["code"].asText())
            assertEquals(1, stale["params"]["version"].asLong())
            assertTrue(call(patch("$base/vouchers/$id"), body = mapOf("version" to 1, "validTo" to null))["validTo"].isNull)
            assertEquals(
                "code",
                call(patch("$base/vouchers/$id"), body = mapOf("version" to 2, "code" to "X2"), expected = 400)["params"]["field"].asText(),
            )
            assertEquals(
                "version",
                call(patch("$base/vouchers/$id"), body = mapOf("value" to 2), expected = 400)["params"]["field"].asText(),
            )

            assertEquals(2, call(get("$base/vouchers?q=v26"))["items"].size())
            assertEquals(listOf("V26-0002"), call(get("$base/vouchers?active=false"))["items"].map { it["code"].asText() })
            assertEquals(0, call(get("$base/vouchers?q=%25"))["items"].size())
            val page = call(get("$base/vouchers?size=2"))
            assertEquals(2, page["items"].size())
            assertTrue(page["hasNext"].asBoolean())
            assertEquals("size", call(get("$base/vouchers?size=101"), expected = 400)["params"]["field"].asText())
        }

        @Test fun `quote date validation exposes distinct stable reasons`() {
            val valid =
                mapOf<String, Any?>(
                    "checkIn" to "$checkIn",
                    "checkOut" to "${checkIn.plusSeconds(3600)}",
                    "rooms" to listOf(mapOf("roomTypeId" to "type-a")),
                )
            val cases =
                listOf(
                    Triple(valid - "checkIn", "checkIn", "CHECK_IN_REQUIRED"),
                    Triple(valid + ("checkIn" to null), "checkIn", "CHECK_IN_REQUIRED"),
                    Triple(valid - "checkOut", "checkOut", "CHECK_OUT_REQUIRED"),
                    Triple(valid + ("checkOut" to null), "checkOut", "CHECK_OUT_REQUIRED"),
                    Triple(valid + ("checkIn" to "2026-10-01T14:00:00"), "checkIn", "INVALID_DATE_TIME_FORMAT"),
                    Triple(valid + ("checkOut" to 123), "checkOut", "INVALID_DATE_TIME_FORMAT"),
                    Triple(valid + ("checkOut" to ""), "checkOut", "INVALID_DATE_TIME_FORMAT"),
                    Triple(valid + ("checkOut" to "$checkIn"), "checkOut", "CHECK_OUT_MUST_BE_AFTER_CHECK_IN"),
                    Triple(valid + ("checkOut" to "${checkIn.minusSeconds(1)}"), "checkOut", "CHECK_OUT_MUST_BE_AFTER_CHECK_IN"),
                )
            for ((body, field, reason) in cases) {
                val refused = call(post("$base/quotes"), body = body, expected = 400)
                assertEquals("PRICING_INVALID_INPUT", refused["code"].asText())
                assertEquals(field, refused["params"]["field"].asText())
                assertEquals(reason, refused["params"]["reason"].asText())
            }
        }

        @Test fun `quotes apply rate plans seasons in business dates and vouchers`() {
            rate("type-a", 500_000)
            rate("type-a2", 800_000)
            call(
                post("$base/seasons"),
                body = mapOf("name" to "October", "fromDate" to "2026-10-02", "toDate" to "2026-10-31", "deltaPct" to 20),
                expected = 201,
            )
            voucher(mapOf("code" to "TEN", "type" to "PERCENT", "value" to 10, "maxDiscount" to 150_000))
            voucher(mapOf("code" to "BIG", "type" to "FIXED", "value" to 100_000, "minSpend" to 5_000_000))
            val rooms = listOf(mapOf("roomTypeId" to "type-a", "ratePlan" to "DAY"), mapOf("roomTypeId" to "type-a2"))
            // 2026-10-01T16:59:59Z is still 1 October in Asia/Ho_Chi_Minh, so the night it sleeps is outside the season.
            val before =
                call(
                    post("$base/quotes"),
                    staff,
                    mapOf("checkIn" to "2026-10-01T16:59:59Z", "checkOut" to "2026-10-02T05:00:00Z", "rooms" to rooms),
                )
            assertEquals(listOf(0, 0), before["rooms"].map { it["seasonPct"].asInt() })
            assertEquals(listOf(500_000L, 800_000L), before["rooms"].map { it["roomTotal"].asLong() })
            // 1 and 2 October: only the second night is in season.
            val quoted =
                call(
                    post("$base/quotes"),
                    staff,
                    mapOf("checkIn" to "$checkIn", "checkOut" to "2026-10-03T05:00:00Z", "rooms" to rooms, "voucherCode" to "ten"),
                )
            assertEquals(listOf("DAY", "DAY"), quoted["rooms"].map { it["ratePlan"].asText() })
            assertEquals(listOf(1_100_000L, 1_760_000L), quoted["rooms"].map { it["roomTotal"].asLong() })
            assertEquals(listOf(10, 10), quoted["rooms"].map { it["seasonPct"].asInt() })
            assertEquals(
                listOf("2026-10-01" to 0, "2026-10-02" to 20),
                quoted["rooms"][0]["dates"].map { it["date"].asText() to it["seasonPct"].asInt() },
            )
            assertEquals(listOf(800_000L, 960_000L), quoted["rooms"][1]["dates"].map { it["amount"].asLong() })
            assertEquals(2_860_000, quoted["subtotal"].asLong())
            assertEquals(150_000, quoted["discount"].asLong())
            assertEquals(2_710_000, quoted["total"].asLong())
            assertEquals("TEN", quoted["voucherCode"].asText())
            assertEquals(2, quoted["nights"].asLong())

            // OVERNIGHT sells one night inside the hotel window (default 22:00 to 12:00 the next day).
            val overnight = listOf(mapOf("roomTypeId" to "type-a", "ratePlan" to "OVERNIGHT"))
            val night =
                call(
                    post("$base/quotes"),
                    body = mapOf("checkIn" to "2026-10-01T15:30:00Z", "checkOut" to "2026-10-02T04:00:00Z", "rooms" to overnight),
                )
            assertEquals(listOf("2026-10-01"), night["rooms"][0]["dates"].map { it["date"].asText() })
            val outside =
                call(
                    post("$base/quotes"),
                    body = mapOf("checkIn" to "$checkIn", "checkOut" to "2026-10-02T04:00:00Z", "rooms" to overnight),
                    expected = 400,
                )
            assertEquals("PRICING_OVERNIGHT_OUT_OF_WINDOW", outside["code"].asText())
            assertEquals("22:00", outside["params"]["startTime"].asText())
            assertEquals("12:00", outside["params"]["endTime"].asText())

            val stay = mapOf("checkIn" to "$checkIn", "checkOut" to "${checkIn.plusSeconds(3 * 3600)}")
            val hourly =
                call(
                    post("$base/quotes"),
                    body =
                        stay + ("rooms" to listOf(mapOf("roomTypeId" to "type-a"))) + ("voucherCode" to ""),
                )
            assertEquals("HOUR", hourly["rooms"][0]["ratePlan"].asText())
            assertEquals(200_000, hourly["total"].asLong())
            assertEquals(3, hourly["hours"].asLong())
            val spend = call(post("$base/quotes"), body = stay + ("rooms" to rooms) + ("voucherCode" to "BIG"), expected = 409)
            assertEquals("PRICING_VOUCHER_MIN_SPEND", spend["code"].asText())
            assertEquals(5_000_000, spend["params"]["minSpend"].asLong())
            assertEquals(
                "PRICING_VOUCHER_NOT_FOUND",
                call(
                    post("$base/quotes"),
                    body =
                        stay + ("rooms" to rooms) + ("voucherCode" to "NOPE"),
                    expected = 404,
                )["code"].asText(),
            )
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,created_at,updated_at) values ('type-a3','hotel-a','A3','Unpriced',1,0,2,0,now(),now())",
            )
            val missing = call(post("$base/quotes"), body = stay + ("rooms" to listOf(mapOf("roomTypeId" to "type-a3"))), expected = 409)
            assertEquals("PRICING_RATE_MISSING", missing["code"].asText())
            assertEquals("type-a3", missing["params"]["roomTypeId"].asText())
            val backwards = mapOf("checkIn" to "$checkIn", "checkOut" to "$checkIn", "rooms" to rooms)
            assertEquals("checkOut", call(post("$base/quotes"), body = backwards, expected = 400)["params"]["field"].asText())
            assertEquals(
                "ratePlan",
                call(
                    post("$base/quotes"),
                    body =
                        stay + ("rooms" to listOf(mapOf("roomTypeId" to "type-a", "ratePlan" to "WEEK"))),
                    expected = 400,
                )["params"]["field"].asText(),
            )
        }

        @Test fun `booking ports redeem once per booking exclude their own use and release`() {
            rate("type-a", 500_000)
            voucher(mapOf("code" to "ONCE", "type" to "PERCENT", "value" to 10, "quota" to 1))
            voucher(mapOf("code" to "FLAT", "type" to "FIXED", "value" to 70_000))
            val first = redeem.execute(RedeemVoucherCommand("hotel-a", "booking-1", "once", 500_000))
            assertEquals(50_000, first.discount)
            assertEquals(1, first.usedCount)
            val repriced = redeem.execute(RedeemVoucherCommand("hotel-a", "booking-1", "ONCE", 1_000_000))
            assertEquals(100_000, repriced.discount)
            assertEquals(1, repriced.usedCount)
            assertEquals(1, jdbc.queryForObject("select count(*) from voucher_redemptions", Int::class.java))
            failure("PRICING_VOUCHER_QUOTA_EXCEEDED") { redeem.execute(RedeemVoucherCommand("hotel-a", "booking-2", "ONCE", 500_000)) }

            val stay = QuoteStayQuery("hotel-a", checkIn, checkIn.plus(Duration.ofDays(1)), listOf(StayRoomQuery("type-a")), "ONCE")
            failure("PRICING_VOUCHER_QUOTA_EXCEEDED") { quoteStay.execute(stay) }
            assertEquals(50_000, quoteStay.execute(stay.copy(bookingId = "booking-1")).discount)
            failure("PRICING_VOUCHER_NOT_FOUND") { redeem.execute(RedeemVoucherCommand("hotel-b", "booking-1", "ONCE", 1)) }

            val switched = redeem.execute(RedeemVoucherCommand("hotel-a", "booking-1", "FLAT", 500_000))
            assertEquals(70_000, switched.discount)
            assertEquals(0, usedCount("ONCE"))
            assertEquals(1, usedCount("FLAT"))

            // Joined transaction: a failure after redeeming rolls the redemption back with the caller's work.
            assertThrows(IllegalStateException::class.java) {
                inTransaction {
                    redeem.execute(RedeemVoucherCommand("hotel-a", "booking-2", "ONCE", 500_000))
                    assertEquals(1, usedCount("ONCE"))
                    error("booking failed")
                }
            }
            assertEquals(0, usedCount("ONCE"))
            val released = release.execute(ReleaseVoucherCommand("hotel-a", "booking-1"))
            assertTrue(released.released)
            assertEquals("FLAT", released.code)
            assertEquals(0, usedCount("FLAT"))
            val nothing = release.execute(ReleaseVoucherCommand("hotel-a", "booking-1"))
            assertFalse(nothing.released)
            assertNull(nothing.code)
            val version = jdbc.queryForObject("select max(version) from vouchers", Long::class.java)
            assertEquals(0, version)
        }

        @Test fun `two bookings racing for the last quota slot get exactly one redemption`() {
            voucher(mapOf("code" to "LAST", "type" to "FIXED", "value" to 10_000, "quota" to 1))
            val ready = CountDownLatch(2)
            val go = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val outcomes =
                    listOf("booking-1", "booking-2")
                        .map { booking ->
                            pool.submit(
                                Callable {
                                    ready.countDown()
                                    go.await()
                                    runCatching { redeem.execute(RedeemVoucherCommand("hotel-a", booking, "LAST", 100_000)) }
                                },
                            )
                        }.also {
                            ready.await(5, TimeUnit.SECONDS)
                            go.countDown()
                        }.map { it.get(20, TimeUnit.SECONDS) }
                assertEquals(1, outcomes.count { it.isSuccess })
                assertEquals(
                    "PRICING_VOUCHER_QUOTA_EXCEEDED",
                    (outcomes.single { it.isFailure }.exceptionOrNull() as PricingOperationException).code,
                )
            } finally {
                pool.shutdownNow()
            }
            assertEquals(1, usedCount("LAST"))
            assertEquals(1, jdbc.queryForObject("select count(*) from voucher_redemptions", Int::class.java))
        }

        @Test fun `surcharge ports read the stay surcharge policy and price late days from rates`() {
            rate("type-a", 500_000)
            rate("type-a2", 800_000)
            call(
                post("$base/seasons"),
                body =
                    mapOf(
                        "name" to "October",
                        "roomTypeId" to "type-a2",
                        "fromDate" to "2026-10-02",
                        "toDate" to "2026-10-31",
                        "deltaPct" to 25,
                    ),
                expected = 201,
            )
            val scheduledIn = Instant.parse("2026-10-01T07:00:00Z")

            fun early(
                booked: Instant,
                actual: Instant,
                plan: String = "DAY",
            ) = earlyCheckIn.execute(QuoteEarlyCheckInQuery("hotel-a", booked, booked.plus(Duration.ofHours(3)), actual, "type-a", plan))
            val early = early(scheduledIn, scheduledIn.minus(Duration.ofMinutes(60)))
            assertEquals("HOURLY", early.tier)
            assertEquals(60, early.billedMinutes)
            assertEquals(100_000, early.amount)
            assertEquals(500_000, early.dailyRate)
            assertEquals(scheduledIn, early.scheduledCheckIn)
            assertFalse(early.autoApplyToFolio)
            assertEquals("NONE", early(scheduledIn, scheduledIn).tier)
            // A DAY stay booked for 16:00 is early only before the 14:00 standard check-in (stay.check_in_out).
            val bookedLate = Instant.parse("2026-10-01T09:00:00Z")
            assertEquals("NONE", early(bookedLate, scheduledIn).tier)
            // B85: a three-hour package (200,000) arriving two hours early buys two extra hours, capped at the package.
            val hours = early(bookedLate, scheduledIn, "HOUR")
            assertEquals("HOURLY", hours.tier)
            assertEquals(bookedLate, hours.scheduledCheckIn)
            assertEquals(120, hours.billedMinutes)
            assertEquals(100_000, hours.amount)
            assertEquals(200_000, hours.dailyRate)
            assertEquals(200_000, early(bookedLate, bookedLate.minus(Duration.ofHours(10)), "HOUR").amount)
            // B76: a walk-in at 02:00 local on 01/10 (business date 30/09, closing 06:00) is late for that night.
            val afterMidnight = Instant.parse("2026-09-30T19:00:00Z")
            val walkIn = early(afterMidnight, afterMidnight)
            assertEquals("NONE", walkIn.tier)
            assertEquals(Instant.parse("2026-09-30T07:00:00Z"), walkIn.scheduledCheckIn)
            // Ten hours early is a full night, never more than the night's rate.
            val night = early(scheduledIn, scheduledIn.minus(Duration.ofHours(10)))
            assertEquals("FULL_DAY", night.tier)
            assertEquals(500_000, night.amount)
            failure("PRICING_INVALID_INPUT") { early(scheduledIn, scheduledIn, "WEEK") }

            val scheduledOut = Instant.parse("2026-10-02T05:00:00Z")
            val rooms = listOf("type-a", "type-a2")
            val days = listOf("DAY", "DAY")
            val half =
                lateCheckOut.execute(
                    QuoteLateCheckOutQuery("hotel-a", scheduledOut, scheduledOut.plus(Duration.ofHours(4)), rooms, days),
                )
            assertEquals("HALF_DAY", half.tier)
            assertEquals(1_500_000, half.dailyRate)
            assertEquals(750_000, half.amount)
            val hourly =
                lateCheckOut.execute(
                    QuoteLateCheckOutQuery(
                        "hotel-a",
                        scheduledOut,
                        scheduledOut.plus(Duration.ofMinutes(40)),
                        listOf("type-a3"),
                        listOf("DAY"),
                    ),
                )
            assertEquals("HOURLY", hourly.tier)
            assertEquals(50_000, hourly.amount)
            assertNull(hourly.dailyRate)
            val extend =
                lateCheckOut.execute(
                    QuoteLateCheckOutQuery("hotel-a", scheduledOut, scheduledOut.plus(Duration.ofHours(24)), rooms, days),
                )
            // A DAY stay a whole day late owes that night (priced by its date by the caller), not an extension.
            assertEquals("NONE", extend.tier)
            assertEquals(1, extend.overdueNights)
            assertEquals(scheduledOut, extend.scheduledCheckOut)
            assertEquals(0, extend.amount)
            val more =
                lateCheckOut.execute(
                    QuoteLateCheckOutQuery("hotel-a", scheduledOut, scheduledOut.plus(Duration.ofHours(51)), rooms, days),
                )
            assertEquals(2, more.overdueNights)
            assertEquals(180, more.lateMinutes)

            // An HOUR package pays the late cascade (extra hour 50 000, overnight 300 000, day 500 000), due 12:00 local.
            fun hourLate(
                after: Duration,
                types: List<String> = listOf("type-a"),
            ) = lateCheckOut.execute(
                QuoteLateCheckOutQuery("hotel-a", scheduledOut, scheduledOut.plus(after), types, types.map { "HOUR" }),
            )
            // Left 16:00: four extra hours.
            val evening = hourLate(Duration.ofHours(4))
            assertEquals("HOURLY", evening.tier)
            assertEquals(200_000, evening.amount)
            assertEquals(0, evening.overdueNights)
            assertEquals(500_000, evening.dailyRate)
            // Left 21:30: nine and a half extra hours would pass one overnight, which is the cap.
            assertEquals(300_000, hourLate(Duration.ofMinutes(570)).amount)
            // Left 09:00 the next day: past the 22:00 overnight start, one overnight.
            val morning = hourLate(Duration.ofHours(21))
            assertEquals("OVERNIGHT", morning.tier)
            assertEquals(300_000, morning.amount)
            assertEquals(0, morning.overdueNights)
            // Left 15:00 the next day: one day (a night, priced by its date by the caller) and three extra hours.
            val nextDay = hourLate(Duration.ofHours(27))
            assertEquals(1, nextDay.overdueNights)
            assertEquals("HOURLY", nextDay.tier)
            assertEquals(150_000, nextDay.amount)
            assertEquals(180, nextDay.lateMinutes)
            // Two days late: two nights, the rest again at level 0.
            val twoDays = hourLate(Duration.ofHours(51))
            assertEquals(2, twoDays.overdueNights)
            assertEquals(150_000, twoDays.amount)
            // The seasons of the date the rest counts from price every level: type-a2 is +25% from 02/10.
            val seasonal = hourLate(Duration.ofHours(4), listOf("type-a2"))
            assertEquals(250_000, seasonal.amount)
            assertEquals(1_000_000, seasonal.dailyRate)
            // Rooms leaving together add their prices level by level before the cap.
            assertEquals(450_000, hourLate(Duration.ofHours(4), listOf("type-a", "type-a2")).amount)
            assertEquals(675_000, hourLate(Duration.ofHours(21), listOf("type-a", "type-a2")).amount)
            // A room type without a rate has no price to charge by: PRICING_RATE_MISSING, nothing made up.
            failure("PRICING_RATE_MISSING") { hourLate(Duration.ofHours(4), listOf("type-a3")) }
            assertEquals(0, hourLate(Duration.ofMinutes(10), listOf("type-a3")).amount)
            failure("PRICING_RATE_MISSING") {
                lateCheckOut.execute(
                    QuoteLateCheckOutQuery(
                        "hotel-a",
                        scheduledOut,
                        scheduledOut.plus(Duration.ofHours(8)),
                        listOf("type-a3"),
                        listOf("DAY"),
                    ),
                )
            }
            failure(
                "PRICING_INVALID_INPUT",
            ) { lateCheckOut.execute(QuoteLateCheckOutQuery("hotel-a", scheduledOut, scheduledOut, emptyList(), emptyList())) }
            failure("PRICING_INVALID_INPUT") {
                lateCheckOut.execute(QuoteLateCheckOutQuery("hotel-a", scheduledOut, scheduledOut, rooms, listOf("DAY")))
            }
            // A DAY stay booked to leave at 10:00 is late only from the 12:00 standard check-out on.
            val bookedOut = Instant.parse("2026-10-02T03:00:00Z")
            val leftAt = Instant.parse("2026-10-02T07:00:00Z")
            val anchored = lateCheckOut.execute(QuoteLateCheckOutQuery("hotel-a", bookedOut, leftAt, listOf("type-a"), listOf("DAY")))
            assertEquals("HOURLY", anchored.tier)
            assertEquals(120, anchored.lateMinutes)
            assertEquals(500_000, anchored.dailyRate)
            // A departure the booking agreed past the standard time (14:00) is not late; an HOUR stay keeps its time.
            assertEquals(
                "NONE",
                lateCheckOut.execute(QuoteLateCheckOutQuery("hotel-a", leftAt, leftAt, listOf("type-a"), listOf("DAY"))).tier,
            )
            val hourStay = QuoteLateCheckOutQuery("hotel-a", bookedOut, leftAt, listOf("type-a"), listOf("HOUR"))
            assertEquals(240, lateCheckOut.execute(hourStay).lateMinutes)
        }
    }
