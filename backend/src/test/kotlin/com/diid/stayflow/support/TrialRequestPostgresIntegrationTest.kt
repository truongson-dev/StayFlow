package com.diid.stayflow.support

import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.shared.testing.CapturingMailSender
import com.diid.stayflow.shared.testing.CapturingMailSender.Companion.bodies
import com.diid.stayflow.support.application.port.outbound.TrialRequestCaptcha
import com.diid.stayflow.support.application.port.outbound.TrialRequestCaptchaVerdict
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.mail.Message
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeMessage
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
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
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import java.util.Base64

@SpringBootTest(properties = ["staff.work-shift.expiry-enabled=false"])
@AutoConfigureMockMvc
@Import(TrialRequestPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class TrialRequestPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val smtp: CapturingMailSender,
    ) {
        companion object {
            private val supportMediaRoot =
                java.nio.file.Files
                    .createTempDirectory("trial-request-integration-")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("support.media.root") { supportMediaRoot.toString() }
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

        /** Google is never called: the token itself names the verdict. */
        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun trialRequestTestCaptcha() =
                TrialRequestCaptcha { token ->
                    when (token) {
                        "pass" -> TrialRequestCaptchaVerdict.PASSED
                        "down" -> TrialRequestCaptchaVerdict.UNAVAILABLE
                        else -> TrialRequestCaptchaVerdict.REJECTED
                    }
                }

            /** Trial mail runs through the real after-commit and MIME adapters, ending here instead of SMTP. */
            @Bean @Primary
            fun trialRequestTestMailSender() = CapturingMailSender()
        }

        private val password = "correct-password-123"
        private val base = "/api/support/trial-requests"
        private val trialPermissions = listOf("admin.trial.read", "admin.trial.claim", "admin.trial.status")
        private lateinit var admin: String
        private lateinit var agencyA: String
        private lateinit var agencyB: String
        private lateinit var agencyAId: String
        private lateinit var agencyBAccountId: String
        private lateinit var agencyBId: String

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
        ): String {
            val credentials = mapOf("type" to type, "email" to email, "password" to password)
            val challenge = call(post("/api/authentication/otp/request"), body = credentials)["challengeId"].asText()
            val proof = mapOf("challengeId" to challenge, "code" to mail.code(email))
            return call(post("/api/authentication/otp/verify"), body = proof)["accessToken"].asText()
        }

        private var visitors = 0

        /** Visitor [visitor] writes from an[visitor]@example.test and 09010000[visitor]. */
        private fun form(
            need: String = "Muốn dùng thử cho khách sạn 30 phòng ở Đà Nẵng.",
            visitor: Int = 1,
        ) = mapOf(
            "fullName" to "Nguyễn Văn An",
            "phone" to "09010000%02d".format(visitor),
            "email" to "an$visitor@example.test",
            "need" to need,
            "note" to "Gọi sau 14h",
            "captchaToken" to "pass",
        )

        /** Each call is a new visitor, so the duplicate guard never refuses it. */
        private fun submit(need: String = "Muốn dùng thử cho khách sạn 30 phòng ở Đà Nẵng.") =
            call(post(base), body = form(need, ++visitors), status = 201)["id"].asText()

        private fun cancel(
            reason: String?,
            note: String? = null,
        ) = mapOf("status" to "CANCELLED", "cancelReason" to reason, "cancelNote" to note)

        private fun ids(
            token: String,
            status: String? = null,
        ) = call(get(base).apply { if (status != null) param("status", status) }, token)["items"].map { it["id"].asText() }.toSet()

        /** Mail leaves on the support mail thread after commit, so wait for it; earlier tests may still be delivering. */
        private fun mails(
            code: String,
            count: Int,
        ): List<MimeMessage> {
            val deadline = System.nanoTime() + 10_000_000_000
            while (true) {
                val found = smtp.messages.filter { it.subject.contains(code) }
                if (found.size >= count || System.nanoTime() > deadline) return found
                Thread.sleep(20)
            }
        }

        private fun MimeMessage.to() = (getRecipients(Message.RecipientType.TO).single() as InternetAddress).address

        private fun accessPath(id: String) = "/api/authorization/admin/accounts/agency:$id"

        @Test fun `kanban queries paginate count and filter by status time without exposing hidden contact`() {
            val open = submit("Visible needle 100%")
            val mine = submit("Mine")
            val theirs = submit("Other")
            val closed = submit("Closed")
            call(post("$base/$mine/claim"), agencyA)
            call(post("$base/$theirs/claim"), agencyB)
            call(post("$base/$closed/claim"), agencyA)
            call(put("$base/$closed/status"), agencyA, mapOf("status" to "COMPLETED"))
            jdbc.update(
                "update support_trial_requests set created_at = '2026-01-01T00:00:00Z', claimed_at = case when claimed_at is not null then '2026-10-10T00:00:00Z'::timestamptz else null end, updated_at = '2026-10-18T00:00:00Z'",
            )
            val range = get(base).param("from", "2026-10-18T00:00:00Z").param("to", "2026-10-19T00:00:00Z").param("size", "1")
            val result = call(range, agencyA)
            assertEquals(listOf(closed), result["items"].map { it["id"].asText() })
            assertEquals(1, result["total"].asInt())
            assertEquals(1, result["statusCounts"]["COMPLETED"].asInt())
            assertEquals(0, result["statusCounts"]["OPEN"].asInt())
            val all = call(get(base).param("size", "1"), agencyA)
            assertEquals(3, all["total"].asInt())
            assertTrue(all["hasNext"].asBoolean())
            assertEquals(1, all["items"].size())
            val second = call(get(base).param("size", "1").param("page", "1"), agencyA)
            assertFalse(all["items"][0]["id"] == second["items"][0]["id"])
            val hiddenEmail = jdbc.queryForObject("select email from support_trial_requests where id=?", String::class.java, theirs)!!
            assertEquals(0, call(get(base).param("search", hiddenEmail), agencyA)["total"].asInt())
            assertEquals(1, call(get(base).param("search", hiddenEmail), agencyB)["total"].asInt())
            assertEquals(1, call(get(base).param("search", hiddenEmail), admin)["total"].asInt())
            val literal = call(get(base).param("search", "100%"), agencyA)
            assertEquals(listOf(open), literal["items"].map { it["id"].asText() })
            assertEquals(0, call(get(base).param("search", "_"), agencyA)["total"].asInt())
            val claimed = call(get(base).param("status", "CLAIMED"), agencyA)
            assertEquals(1, claimed["total"].asInt())
            assertEquals(1, claimed["statusCounts"]["COMPLETED"].asInt())
            assertEquals(0, call(get(base).param("status", "COMPLETED").param("to", "2026-10-18T00:00:00Z"), agencyA)["total"].asInt())
            call(get(base).param("from", "2026-10-19T00:00:00Z").param("to", "2026-10-18T00:00:00Z"), agencyA, status = 400)
        }

        @Test fun `mine is bound to the signed in Agency and filters rows pagination and counts together`() {
            submit("Shared pool")
            val mine = submit("Needle mine")
            val completed = submit("Completed mine")
            val cancelled = submit("Cancelled mine")
            val theirs = submit("Needle other")
            listOf(mine, completed, cancelled).forEach { call(post("$base/$it/claim"), agencyA) }
            call(post("$base/$theirs/claim"), agencyB)
            call(put("$base/$completed/status"), agencyA, mapOf("status" to "COMPLETED"))
            call(put("$base/$cancelled/status"), agencyA, cancel("NO_LONGER_NEEDED"))
            val first = call(get(base).param("mine", "true").param("size", "2"), agencyA)
            assertEquals(3, first["total"].asInt())
            assertTrue(first["hasNext"].asBoolean())
            assertEquals(0, first["statusCounts"]["OPEN"].asInt())
            listOf("CLAIMED", "COMPLETED", "CANCELLED").forEach { assertEquals(1, first["statusCounts"][it].asInt()) }
            val second = call(get(base).param("mine", "true").param("size", "2").param("page", "1"), agencyA)
            assertFalse(second["hasNext"].asBoolean())
            assertEquals(setOf(mine, completed, cancelled), (first["items"] + second["items"]).map { it["id"].asText() }.toSet())
            val open = call(get(base).param("mine", "true").param("status", "OPEN"), agencyA)
            assertEquals(0, open["total"].asInt())
            assertEquals(0, open["items"].size())
            assertEquals(1, open["statusCounts"]["CLAIMED"].asInt())
            assertEquals(1, call(get(base).param("mine", "true").param("search", "Needle"), agencyA)["total"].asInt())
            assertEquals(0, call(get(base).param("mine", "true").param("search", "other"), agencyA)["total"].asInt())
            assertEquals(listOf(theirs), call(get(base).param("mine", "true"), agencyB)["items"].map { it["id"].asText() })
            assertEquals(4, call(get(base).param("mine", "false"), agencyA)["total"].asInt())
            assertEquals(5, call(get(base), admin)["total"].asInt())
            call(get(base).param("mine", "true"), admin, status = 400)
            jdbc.update("update support_trial_requests set updated_at='2020-01-01T00:00:00Z' where id=?", completed)
            val recent = call(get(base).param("mine", "true").param("from", "2026-01-01T00:00:00Z"), agencyA)
            assertEquals(2, recent["total"].asInt())
            assertEquals(0, recent["statusCounts"]["COMPLETED"].asInt())
            call(put("$base/$mine/release"), admin)
            assertEquals(2, call(get(base).param("mine", "true"), agencyA)["total"].asInt())
            call(post("$base/$mine/claim"), agencyB)
            assertEquals(2, call(get(base).param("mine", "true"), agencyB)["total"].asInt())
        }

        @Test fun `Agency visibility includes only open and own records across every status and query`() {
            val open = submit("Shared")
            val owned = mutableMapOf<String, String>()
            val foreign = mutableListOf<String>()
            for (status in listOf("CLAIMED", "COMPLETED", "CANCELLED")) {
                val mine = submit("Own $status")
                val theirs = submit("Foreign $status")
                owned[status] = mine
                foreign += theirs
                call(post("$base/$mine/claim"), agencyA)
                call(post("$base/$theirs/claim"), agencyB)
                if (status != "CLAIMED") {
                    val body = if (status == "CANCELLED") cancel("NO_LONGER_NEEDED") else mapOf("status" to status)
                    call(put("$base/$mine/status"), agencyA, body)
                    call(put("$base/$theirs/status"), agencyB, body)
                }
            }
            val unclaimed = submit("Unclaimed cancellation")
            call(put("$base/$unclaimed/status"), admin, cancel("INVALID"))
            val first = call(get(base).param("mine", "false").param("size", "2"), agencyA)
            val second = call(get(base).param("size", "2").param("page", "1"), agencyA)
            assertEquals(4, first["total"].asInt())
            assertTrue(first["hasNext"].asBoolean())
            assertFalse(second["hasNext"].asBoolean())
            assertEquals(owned.values.toSet() + open, (first["items"] + second["items"]).map { it["id"].asText() }.toSet())
            listOf("OPEN", "CLAIMED", "COMPLETED", "CANCELLED").forEach {
                assertEquals(1, first["statusCounts"][it].asInt())
            }
            for ((status, id) in owned) {
                val column = call(get(base).param("status", status), agencyA)
                assertEquals(listOf(id), column["items"].map { it["id"].asText() })
                assertEquals(1, column["total"].asInt())
            }
            assertEquals(0, call(get(base).param("search", "Foreign"), agencyA)["total"].asInt())
            for (id in foreign) {
                val code = jdbc.queryForObject("select code from support_trial_requests where id=?", String::class.java, id)!!
                val result = call(get(base).param("search", code), agencyA)
                assertEquals(0, result["total"].asInt())
                assertTrue(result["statusCounts"].all { it.asInt() == 0 })
            }
            assertEquals(8, call(get(base), admin)["total"].asInt())
            val released = owned.getValue("CLAIMED")
            call(put("$base/$released/release"), admin)
            assertTrue(released in ids(agencyA) && released in ids(agencyB))
            call(post("$base/$released/claim"), agencyB)
            assertFalse(released in ids(agencyA))
            assertEquals(3, call(get(base), agencyA)["total"].asInt())
        }

        @BeforeEach fun seed() {
            jdbc.execute(
                "TRUNCATE admins, agency_organizations, agency_accounts, auth_login_identities, auth_refresh_sessions, " +
                    "auth_challenges, support_trial_requests CASCADE",
            )
            smtp.messages.clear()
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values ('admin','Admin','admin@example.test',?,'test-only',now(),now())",
                passwords.passwordHash(password),
            )
            admin = signIn("ADMIN", "admin@example.test")
            agencyAId =
                call(
                    post("/api/agency/organizations"),
                    admin,
                    mapOf("name" to "Agency A", "email" to "a@example.test", "password" to password),
                    201,
                )["id"].asText()
            agencyBId =
                call(
                    post("/api/agency/organizations"),
                    admin,
                    mapOf("name" to "Agency B", "email" to "b@example.test", "password" to password),
                    201,
                )["id"].asText()
            agencyA = signIn("AGENCY", "a@example.test")
            agencyB = signIn("AGENCY", "b@example.test")
            agencyBAccountId = call(get("/api/authentication/me"), agencyB)["id"].asText()
        }

        @Test fun `website submission is public, validated and never echoes personal data`() {
            val response =
                mvc
                    .perform(post(base).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(form())))
                    .andReturn()
                    .response
            assertEquals(201, response.status, response.contentAsString)
            assertTrue(response.getHeader("Cache-Control").orEmpty().contains("no-store"))
            val created = json.readTree(response.contentAsString)
            assertEquals("OPEN", created["status"].asText())
            assertTrue(created["code"].asText().startsWith("TR-"))
            assertEquals(setOf("id", "code", "status", "createdAt"), created.fieldNames().asSequence().toSet())
            call(post(base), body = form() - "email", status = 400)
            call(post(base), body = form() + ("email" to "not-an-email"), status = 400)
            call(post(base), body = form() + ("fullName" to "  "), status = 400)
            call(post(base), body = form() + ("note" to "n".repeat(2001)), status = 400)
            assertEquals(1, jdbc.queryForObject("select count(*) from support_trial_requests", Int::class.java))
            call(get(base), status = 401)
            call(post("$base/${created["id"].asText()}/claim"), status = 401)
            val stored = call(get(base), admin)["items"].single()
            assertEquals("Nguyễn Văn An", stored["fullName"].asText())
            assertEquals("Gọi sau 14h", stored["note"].asText())
            assertEquals("vi", jdbc.queryForObject("select language from support_trial_requests", String::class.java))
        }

        @Test fun `submission mails the visitor in the website language and every Agency, and claim and completion name the Agency`() {
            val response =
                mvc
                    .perform(
                        post(base)
                            .header("Accept-Language", "en-US,en;q=0.9")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsString(form())),
                    ).andReturn()
                    .response
            assertEquals(201, response.status, response.contentAsString)
            val created = json.readTree(response.contentAsString)
            val (id, code) = created["id"].asText() to created["code"].asText()
            assertEquals("en", jdbc.queryForObject("select language from support_trial_requests where id=?", String::class.java, id))
            val submitted = mails(code, 3)
            assertEquals(setOf("an1@example.test", "a@example.test", "b@example.test"), submitted.map { it.to() }.toSet())
            val receipt = submitted.single { it.to() == "an1@example.test" }
            assertEquals("[StayFlow] Trial registration confirmation – Code $code", receipt.subject)
            assertTrue(
                bodies(receipt)
                    .getValue("text/html")
                    .contains("src=\"https://room.example.test/api/support/mail/stayflow-logo.png\""),
            )
            for (announcement in submitted.filter { it.to() != "an1@example.test" }) {
                val text = bodies(announcement).getValue("text/plain")
                assertTrue(text.contains("https://console.example.test/console/provider/trial-requests"), text)
                assertFalse(text.contains("0901000001") || text.contains("an1@example.test") || text.contains("Gọi sau 14h"), text)
            }
            call(post("$base/$id/claim"), agencyA)
            val claimed = mails(code, 4).filter { it !in submitted }.single()
            assertEquals("an1@example.test", claimed.to())
            assertEquals("a@example.test", (claimed.replyTo.single() as InternetAddress).address)
            assertEquals("[StayFlow] Trial registration accepted by an agency – Code $code", claimed.subject)
            call(put("$base/$id/status"), agencyA, mapOf("status" to "COMPLETED"))
            val completed = mails(code, 5).filter { it !in submitted && it != claimed }.single()
            assertEquals("an1@example.test", completed.to())
            assertEquals("a@example.test", (completed.replyTo.single() as InternetAddress).address)
            assertEquals("[StayFlow] Getting started completed – Code $code", completed.subject)
            // The visitor may have no account yet, so the completion mail offers the website app downloads.
            assertTrue(bodies(completed).getValue("text/html").contains("href=\"https://room.example.test/landing-page/#ung-dung\""))
        }

        @Test fun `first Agency claim wins and the loser sees the holder without customer contact`() {
            val id = submit()
            assertTrue(id in ids(agencyA) && id in ids(agencyB))
            val claimed = call(post("$base/$id/claim"), agencyA)
            assertEquals("CLAIMED", claimed["status"].asText())
            assertEquals(agencyAId, claimed["claimedByAgencyId"].asText())
            assertFalse(claimed["claimedAt"].isNull)
            assertEquals(
                "Trial request is already claimed by Agency A",
                call(post("$base/$id/claim"), agencyB, status = 409)["message"].asText(),
            )
            call(post("$base/$id/claim"), agencyA, status = 409)
            call(post("$base/$id/claim"), admin, status = 403)
            assertTrue(call(get(base), agencyB)["items"].isEmpty)
            val seenByA = call(get(base), agencyA)["items"].single { it["id"].asText() == id }
            assertEquals("0901000001", seenByA["phone"].asText())
            assertEquals("Agency A", seenByA["claimedByAgencyName"].asText())
            call(put("$base/$id/status"), agencyB, mapOf("status" to "COMPLETED"), 403)
            call(put("$base/$id/status"), agencyA, mapOf("status" to "ACCEPTED"), 400)
            assertEquals("COMPLETED", call(put("$base/$id/status"), agencyA, mapOf("status" to "COMPLETED"))["status"].asText())
            call(put("$base/$id/status"), agencyA, cancel("UNREACHABLE"), 409)
            assertTrue(id in ids(admin) && id in ids(admin, "COMPLETED") && id !in ids(admin, "OPEN"))
            call(get(base).param("status", "NEW"), admin, status = 400)
            call(post("$base/missing/claim"), agencyA, status = 404)
        }

        @Test fun `trial permissions gate Agencies and only Admin releases a claim`() {
            val id = submit()
            assertTrue(id in ids(agencyB))
            call(
                post(accessPath(agencyBAccountId) + "/permissions/revoke"),
                admin,
                mapOf(
                    "expectedRevision" to 0,
                    "permissionCodes" to trialPermissions,
                ),
            )
            call(get(base), agencyB, status = 403)
            call(post("$base/$id/claim"), agencyB, status = 403)
            call(post("$base/$id/claim"), agencyA)
            call(put("$base/$id/release"), agencyA, status = 403)
            val released = call(put("$base/$id/release"), admin)
            assertEquals("OPEN", released["status"].asText())
            assertTrue(released["claimedByAgencyId"].isNull && released["claimedAt"].isNull)
            call(put("$base/$id/release"), admin, status = 409)
            call(
                post(accessPath(agencyBAccountId) + "/permissions/grant"),
                admin,
                mapOf(
                    "expectedRevision" to 1,
                    "permissionCodes" to trialPermissions,
                ),
            )
            assertEquals(agencyBId, call(post("$base/$id/claim"), agencyB)["claimedByAgencyId"].asText())
            assertEquals("CANCELLED", call(put("$base/$id/status"), admin, cancel("UNREACHABLE"))["status"].asText())
            val open = submit("Second")
            call(put("$base/$open/status"), agencyA, cancel("UNREACHABLE"), 403)
            assertEquals("CANCELLED", call(put("$base/$open/status"), admin, cancel("INVALID"))["status"].asText())
        }

        @Test fun `captcha is required and a provider outage fails closed`() {
            assertEquals("SUPPORT_CAPTCHA_FAILED", call(post(base), body = form() - "captchaToken", status = 400)["code"].asText())
            assertEquals(
                "SUPPORT_CAPTCHA_FAILED",
                call(post(base), body = form() + ("captchaToken" to "wrong"), status = 400)["code"].asText(),
            )
            assertEquals(
                "SUPPORT_CAPTCHA_UNAVAILABLE",
                call(post(base), body = form() + ("captchaToken" to "down"), status = 503)["code"].asText(),
            )
            call(post(base), body = form() + ("captchaToken" to "x".repeat(4097)), status = 400)
            assertEquals(0, jdbc.queryForObject("select count(*) from support_trial_requests", Int::class.java))
        }

        @Test fun `an email or phone with an active request cannot register again until it closes`() {
            val first = call(post(base), body = form() + ("phone" to "+84 901-000-001"), status = 201)
            val code = first["code"].asText()
            assertTrue(Regex("TR-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}").matches(code), code)
            assertEquals("0901000001", jdbc.queryForObject("select phone_key from support_trial_requests", String::class.java))
            mails(code, 3)
            for (duplicate in listOf(
                form(visitor = 2) + ("email" to "AN1@example.test"),
                form(visitor = 2) + ("phone" to "090 100 0001"),
            )) {
                val refused = call(post(base), body = duplicate, status = 409)
                assertEquals("SUPPORT_TRIAL_DUPLICATE", refused["code"].asText())
                assertFalse(refused.toString().contains(code))
            }
            assertEquals(1, jdbc.queryForObject("select count(*) from support_trial_requests", Int::class.java))
            val id = first["id"].asText()
            call(post("$base/$id/claim"), agencyA)
            call(post(base), body = form(visitor = 2) + ("email" to "an1@example.test"), status = 409)
            call(put("$base/$id/status"), agencyA, cancel("NO_LONGER_NEEDED"))
            call(post(base), body = form(), status = 201)
            assertEquals(2, jdbc.queryForObject("select count(*) from support_trial_requests", Int::class.java))
        }

        @Test fun `concurrent submissions from one visitor store exactly one request`() {
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val futures =
                    listOf("Một", "Hai").map { need ->
                        pool.submit<Int> {
                            start.await()
                            mvc
                                .perform(post(base).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(form(need))))
                                .andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(201, 409), futures.map { it.get(10, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
            assertEquals(1, jdbc.queryForObject("select count(*) from support_trial_requests", Int::class.java))
        }

        @Test fun `cancelling needs a reason, mails the visitor except for spam and shows the reason to its handlers`() {
            val spam = submit()
            val unreachable = submit()
            call(post("$base/$unreachable/claim"), agencyA)
            call(put("$base/$spam/status"), admin, mapOf("status" to "CANCELLED"), 400)
            call(put("$base/$spam/status"), admin, cancel("SPAM"), 400)
            call(put("$base/$spam/status"), admin, cancel("OTHER"), 400)
            call(put("$base/$spam/status"), admin, cancel("INVALID", "n".repeat(501)), 400)
            call(put("$base/$unreachable/status"), agencyA, mapOf("status" to "COMPLETED", "cancelReason" to "UNREACHABLE"), 400)
            val spamCode = call(put("$base/$spam/status"), admin, cancel("INVALID", "Số ảo"))["code"].asText()
            val closed = call(put("$base/$unreachable/status"), agencyA, cancel("UNREACHABLE", "Gọi 3 lần không nghe"))
            assertEquals("UNREACHABLE", closed["cancelReason"].asText())
            assertEquals("Gọi 3 lần không nghe", closed["cancelNote"].asText())
            val code = closed["code"].asText()
            // One mail thread delivers in order, so the spam cancellation would already be queued ahead of this one.
            val notice = mails(code, 5).single { it.subject.startsWith("[StayFlow] Đăng ký dùng thử đã được đóng") }
            assertEquals("an2@example.test", notice.to())
            assertFalse(bodies(notice).getValue("text/plain").contains("Gọi 3 lần không nghe"))
            assertTrue(bodies(notice).getValue("text/html").contains("href=\"https://room.example.test/landing-page/dung-thu\""))
            assertTrue(mails(spamCode, 3).none { it.subject.startsWith("[StayFlow] Đăng ký dùng thử đã được đóng") })
            assertTrue(call(get(base), agencyB)["items"].isEmpty)
            val seenByA = call(get(base), agencyA)["items"].single { it["id"].asText() == unreachable }
            assertEquals("UNREACHABLE", seenByA["cancelReason"].asText())
            val spamSeenByAdmin = call(get(base), admin)["items"].single { it["id"].asText() == spam }
            assertEquals("INVALID", spamSeenByAdmin["cancelReason"].asText())
            assertEquals("Số ảo", spamSeenByAdmin["cancelNote"].asText())
            assertTrue(call(get(base), agencyA)["items"].none { it["id"].asText() == spam })
        }

        @Test fun `the mail logo is a public cacheable image`() {
            val response = mvc.perform(get("/api/support/mail/stayflow-logo.png")).andReturn().response
            assertEquals(200, response.status)
            assertEquals("image/png", response.contentType)
            assertTrue(response.getHeader("Cache-Control").orEmpty().contains("public"))
            assertTrue(response.contentAsByteArray.size > 1000)
        }

        @Test fun `the mail icons are public cacheable images and nothing else is served beside them`() {
            for (name in listOf("code", "reason")) {
                val response = mvc.perform(get("/api/support/mail/icon-$name.png")).andReturn().response
                assertEquals(200, response.status, name)
                assertEquals("image/png", response.contentType)
                assertTrue(response.getHeader("Cache-Control").orEmpty().contains("public"))
            }
            val unknown = mvc.perform(get("/api/support/mail/icon-other.png")).andReturn().response
            assertEquals(404, unknown.status)
        }

        @Test fun `concurrent claims produce exactly one owner`() {
            val id = submit()
            val start = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val futures =
                    listOf(agencyA, agencyB).map { token ->
                        pool.submit<Int> {
                            start.await()
                            mvc
                                .perform(post("$base/$id/claim").header("Authorization", "Bearer $token"))
                                .andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(200, 409), futures.map { it.get(10, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
            val owner = jdbc.queryForObject("select claimed_by_agency_id from support_trial_requests where id=?", String::class.java, id)
            assertNotNull(owner)
            assertTrue(owner in setOf(agencyAId, agencyBId))
            assertEquals("CLAIMED", jdbc.queryForObject("select status from support_trial_requests where id=?", String::class.java, id))
        }
    }
