package com.diid.stayflow.authentication

import com.diid.stayflow.authentication.adapter.inbound.web.security.AdminNetworkMarker
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.Base64

/**
 * The Admin account is usable only through the private admin network. This runs the real application on a real Tomcat
 * with the marker enforced and a shared secret, so every request is judged by the header alone, as behind the edge proxy:
 * the trusted side adds [AdminNetworkMarker.HEADER], the public side never carries it.
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(IdentityPostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class AdminNetworkGatePostgresIntegrationTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
        private val secrets: PasswordHasher,
        private val json: ObjectMapper,
        private val mail: IdentityPostgresIntegrationTest.TestEmail,
    ) {
        @LocalServerPort
        private var port = 0

        private val http = HttpClient.newHttpClient()

        private class Reply(
            val status: Int,
            val body: String,
        )

        @BeforeEach fun seed() {
            mail.deliveries.clear()
            jdbc.execute("TRUNCATE accommodation_owner, admins, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = secrets.passwordHash(PASSWORD)
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values ('admin','Admin',?,?,'test-only',now(),now())",
                ADMIN_EMAIL,
                hash,
            )
            jdbc.update(
                """insert into accommodation_owner(id,email,login_identity_id,name,phone,is_active,created_at,updated_at)
                values ('owner',?,?,'Owner','0909000111',true,now(),now())""",
                OWNER_EMAIL,
                LoginIdentityFixture.forEmail(jdbc, OWNER_EMAIL, hash),
            )
        }

        private fun send(
            method: String,
            path: String,
            edge: Boolean,
            body: Map<String, Any?>? = null,
            token: String? = null,
        ): Reply {
            val builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:$port$path"))
            if (edge) builder.header(AdminNetworkMarker.HEADER, SECRET)
            if (token != null) builder.header("Authorization", "Bearer $token")
            if (body != null) builder.header("Content-Type", "application/json")
            val publisher =
                body?.let { HttpRequest.BodyPublishers.ofString(json.writeValueAsString(it)) } ?: HttpRequest.BodyPublishers.noBody()
            val response = http.send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
            return Reply(response.statusCode(), response.body())
        }

        private fun post(
            path: String,
            edge: Boolean,
            body: Map<String, Any?>,
        ) = send("POST", "/api/authentication/$path", edge, body)

        private fun tree(reply: Reply): JsonNode = json.readTree(reply.body)

        private fun adminCredentials(
            email: String = ADMIN_EMAIL,
            password: String = PASSWORD,
        ) = mapOf("type" to "ADMIN", "email" to email, "password" to password)

        /** Signs Admin in through the admin network and returns the issued tokens. */
        private fun adminSession(): JsonNode {
            val challenge = tree(post("otp/request", true, adminCredentials()))["challengeId"].asText()
            val code = mail.deliveries.last().code
            val verified = post("otp/verify", true, mapOf("challengeId" to challenge, "code" to code))
            assertEquals(200, verified.status, verified.body)
            return tree(verified)
        }

        @Test fun `a public Admin sign-in is refused exactly like a wrong password or an unknown email`() {
            val refusals =
                listOf(
                    post("otp/request", false, adminCredentials()),
                    post("otp/request", false, adminCredentials(password = "wrong-password-123")),
                    post("otp/request", false, adminCredentials(email = "nobody@example.test")),
                    post("otp/request", true, adminCredentials(password = "wrong-password-123")),
                )
            assertEquals(setOf(401), refusals.map { it.status }.toSet(), refusals.joinToString { it.body })
            assertEquals(1, refusals.map { it.body }.toSet().size, "one identical body, so nothing tells the cases apart")
            assertTrue(mail.deliveries.isEmpty())
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_challenges", Int::class.java))
        }

        @Test fun `Admin signs in and out through the admin network`() {
            val session = adminSession()
            val me = send("GET", "/api/authentication/me", true, token = session["accessToken"].asText())
            assertEquals(200, me.status, me.body)
            assertEquals("ADMIN", tree(me)["type"].asText())
            assertEquals(1, jdbc.queryForObject("select count(*) from auth_refresh_sessions", Int::class.java))
        }

        @Test fun `an Admin one-time code cannot be redeemed from the public side and stays usable inside`() {
            val challenge = tree(post("otp/request", true, adminCredentials()))["challengeId"].asText()
            val code = mail.deliveries.last().code
            val outside = post("otp/verify", false, mapOf("challengeId" to challenge, "code" to code))
            assertEquals(401, outside.status, outside.body)
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_refresh_sessions", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select attempt_count from auth_challenges where id=?", Int::class.java, challenge))
            assertEquals(200, post("otp/verify", true, mapOf("challengeId" to challenge, "code" to code)).status)
        }

        @Test fun `an Admin access token is dead on the public side and alive inside, on every route`() {
            val token = adminSession()["accessToken"].asText()
            for (path in listOf("/api/authentication/me", "/api/notification/admin/notifications/unread-count")) {
                val outside = send("GET", path, false, token = token)
                assertTrue(outside.status in setOf(401, 404), "$path outside: ${outside.status} ${outside.body}")
                assertEquals(200, send("GET", path, true, token = token).status, path)
            }
        }

        @Test fun `the Admin inbox is not served on the public side, with or without a token`() {
            val token = adminSession()["accessToken"].asText()
            for (path in listOf("/notifications", "/notifications/unread-count", "/stream")) {
                for (bearer in listOf(null, token, "garbage")) {
                    val reply = send("GET", "/api/notification/admin$path", false, token = bearer)
                    assertEquals(404, reply.status, "$path bearer=${bearer?.take(4)}: ${reply.body}")
                    assertTrue(reply.body.contains("NOT_FOUND"), reply.body)
                }
            }
            assertEquals(404, send("POST", "/api/notification/admin/notifications/read-all", false, token = token).status)
            // The same routes answer normally through the admin network.
            assertEquals(200, send("GET", "/api/notification/admin/notifications/unread-count", true, token = token).status)
            assertEquals(200, send("POST", "/api/notification/admin/notifications/read-all", true, token = token).status)
        }

        @Test fun `an Admin session refreshes only through the admin network`() {
            val session = adminSession()
            val refresh = mapOf("token" to session["refreshToken"].asText())
            val outside = post("refresh", false, refresh)
            assertEquals(401, outside.status, outside.body)
            // The refused attempt did not burn the token or the session.
            val inside = post("refresh", true, refresh)
            assertEquals(200, inside.status, inside.body)
            val rotated = tree(inside)
            assertEquals(200, send("GET", "/api/authentication/me", true, token = rotated["accessToken"].asText()).status)
        }

        @Test fun `Admin password recovery is answered alike outside and mails a code only inside`() {
            val outside = post("forgot-password", false, mapOf("type" to "ADMIN", "email" to ADMIN_EMAIL))
            val unknown = post("forgot-password", false, mapOf("type" to "ADMIN", "email" to "nobody@example.test"))
            assertEquals(202, outside.status, outside.body)
            assertEquals(202, unknown.status, unknown.body)
            assertTrue(mail.deliveries.isEmpty())
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_challenges", Int::class.java))

            val inside = post("forgot-password", true, mapOf("type" to "ADMIN", "email" to ADMIN_EMAIL))
            assertEquals(202, inside.status, inside.body)
            val challenge = tree(inside)["challengeId"].asText()
            val code = mail.deliveries.single().code
            val reset = mapOf("challengeId" to challenge, "code" to code, "password" to "admin-new-password-123")
            assertEquals(401, post("reset-password", false, reset).status)
            assertEquals(204, post("reset-password", true, reset).status)
        }

        @Test fun `every other account signs in and recovers from the public side as before`() {
            val ownerLogin = mapOf("type" to "OWNER", "email" to OWNER_EMAIL, "password" to PASSWORD)
            for (edge in listOf(false, true)) {
                jdbc.update("update auth_challenges set created_at = created_at - interval '2 minutes'")
                val reply = post("otp/request", edge, ownerLogin)
                assertEquals(200, reply.status, "edge=$edge ${reply.body}")
            }
            val forgot = post("forgot-password", false, mapOf("type" to "OWNER", "email" to OWNER_EMAIL))
            assertEquals(202, forgot.status, forgot.body)
        }

        @Test fun `a forged or repeated marker does not open the admin network`() {
            val forged =
                HttpRequest
                    .newBuilder(URI.create("http://127.0.0.1:$port/api/authentication/otp/request"))
                    .header(AdminNetworkMarker.HEADER, "x".repeat(SECRET.length))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(adminCredentials())))
                    .build()
            assertEquals(401, http.send(forged, HttpResponse.BodyHandlers.ofString()).statusCode())
            val repeated =
                HttpRequest
                    .newBuilder(URI.create("http://127.0.0.1:$port/api/authentication/otp/request"))
                    .header(AdminNetworkMarker.HEADER, SECRET)
                    .header(AdminNetworkMarker.HEADER, SECRET)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(adminCredentials())))
                    .build()
            assertEquals(401, http.send(repeated, HttpResponse.BodyHandlers.ofString()).statusCode())
            assertTrue(mail.deliveries.isEmpty())
        }

        companion object {
            private const val PASSWORD = "correct-password-123"
            private const val ADMIN_EMAIL = "admin@example.test"
            private const val OWNER_EMAIL = "owner@example.test"
            private val SECRET = "edge-secret-for-the-gate-test-".padEnd(40, 'e')

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.admin-network.enforced") { "true" }
                registry.add("authentication.admin-network.secret") { SECRET }
            }
        }
    }
