package com.diid.stayflow.subscription

import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import java.util.Base64
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@Import(CapturedVerificationEmail.Adapters::class)
@Tag("integration")
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class SubscriptionPricesPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val mail: CapturedVerificationEmail,
    ) {
        companion object {
            private val schema = "subscription_prices_" + UUID.randomUUID().toString().replace("-", "")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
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
                registry.add("guest.data-protection.key-id") { "subscription-test" }
                registry.add("guest.data-protection.key") { Base64.getEncoder().encodeToString(ByteArray(32) { 4 }) }
                registry.add("guest.identity-hash-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 5 }) }
            }
        }

        private val password = "subscription-test-password-1"
        private lateinit var admin: String
        private lateinit var agency: String

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String? = null,
            body: Any? = null,
            status: Int = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))
            val response = mvc.perform(request).andReturn().response
            assertEquals(status, response.status)
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun signIn(
            type: String,
            email: String,
        ): String {
            val challenge =
                call(post("/api/authentication/otp/request"), body = mapOf("type" to type, "email" to email, "password" to password))
            return call(
                post("/api/authentication/otp/verify"),
                body =
                    mapOf(
                        "challengeId" to challenge["challengeId"].asText(),
                        "code" to mail.code(email),
                    ),
            )["accessToken"].asText()
        }

        @BeforeAll fun setup() {
            jdbc.update(
                """insert into admins(id,name,email,password_hash,role,created_at,updated_at)
                   values ('price-admin','Admin','price-admin@example.test',?,'test-only',now(),now())""",
                passwords.passwordHash(password),
            )
            admin = signIn("ADMIN", "price-admin@example.test")
            call(
                post("/api/agency/organizations"),
                admin,
                mapOf("name" to "Price agency", "email" to "price-agency@example.test", "password" to password),
                201,
            )
            agency = signIn("AGENCY", "price-agency@example.test")
        }

        @AfterAll fun cleanup() {
            jdbc.execute("drop schema if exists $schema cascade")
        }

        private fun catalog() = call(get("/api/subscriptions/plans"), admin).associateBy { it["code"].asText() }

        private fun change(
            plan: JsonNode,
            monthlyAmount: Long,
        ) = mapOf(
            "code" to plan["code"].asText(),
            "expectedVersionId" to plan["versionId"].asText(),
            "monthlyAmount" to monthlyAmount,
            "discounts" to
                listOf(
                    mapOf("months" to 3, "discountBps" to 500),
                    mapOf("months" to 6, "discountBps" to 1200),
                    mapOf("months" to 12, "discountBps" to 1700),
                ),
        )

        @Test fun `preview publish and read use the same totals with isolated versions and atomic batch conflicts`() {
            val before = catalog()
            val pro = before.getValue("PRO")
            val single = mapOf("changes" to listOf(change(pro, 449000)))
            val public = call(get("/api/subscriptions/public/prices"))
            assertEquals(setOf("STARTER", "PRO", "BUSINESS"), public.map { it["code"].asText() }.toSet())
            public.forEach { assertEquals(setOf("code", "prices"), it.fieldNames().asSequence().toSet()) }
            call(get("/api/subscriptions/plans"), status = 401)
            call(get("/api/subscriptions/prices"), status = 401)
            call(get("/api/subscriptions/prices"), agency, status = 403)
            call(put("/api/subscriptions/prices"), agency, single, 403)
            call(post("/api/subscriptions/prices/preview"), body = single, status = 401)
            val missingDiscount = change(pro, 449000) + ("discounts" to listOf(mapOf("months" to 3)))
            call(put("/api/subscriptions/prices"), admin, mapOf("changes" to listOf(missingDiscount)), 400)
            val preview = call(post("/api/subscriptions/prices/preview"), admin, single).single()
            assertEquals(before, catalog())
            val saved = call(put("/api/subscriptions/prices"), admin, single).single()
            assertEquals(preview["prices"], saved["prices"])
            assertNotEquals(pro["versionId"], saved["versionId"])
            assertEquals(listOf(449000L, 1280000L, 2371000L, 4472000L), saved["prices"].map { it["amount"].asLong() })
            val after = catalog()
            assertEquals(before - "PRO", after - "PRO")
            assertEquals(pro["componentCodes"], after.getValue("PRO")["componentCodes"])
            assertEquals(pro["permissionCodes"], after.getValue("PRO")["permissionCodes"])
            assertEquals(
                pro["prices"].map { it["amount"].asLong() },
                jdbc.queryForList(
                    "select amount from subscription_plan_prices where plan_version_id=? order by months",
                    Long::class.java,
                    pro["versionId"].asText(),
                ),
            )
            val landing = call(get("/api/subscriptions/public/prices")).single { it["code"].asText() == "PRO" }
            val console = call(get("/api/subscriptions/plans"), agency).single { it["code"].asText() == "PRO" }
            assertEquals(console["prices"], landing["prices"])
            assertEquals(saved["prices"], call(get("/api/subscriptions/prices"), admin).single { it["code"].asText() == "PRO" }["prices"])

            val starter = change(after.getValue("STARTER"), 320000)
            val business = change(after.getValue("BUSINESS"), 650000)
            val staleBatch = mapOf("changes" to listOf(starter, business, change(pro, 450000)))
            assertEquals("SUBSCRIPTION_PLAN_CHANGED", call(put("/api/subscriptions/prices"), admin, staleBatch, 409)["code"].asText())
            assertEquals(after, catalog())
            val batch = mapOf("changes" to listOf(starter, business, change(after.getValue("PRO"), 450000)))
            assertEquals(3, call(put("/api/subscriptions/prices"), admin, batch).size())
            val published = catalog()
            for (code in listOf("STARTER", "PRO", "BUSINESS")) {
                assertEquals(after.getValue(code)["revision"].asInt() + 1, published.getValue(code)["revision"].asInt())
            }
        }
    }
