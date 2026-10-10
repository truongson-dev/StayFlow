package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.IdentityPostgresIntegrationTest
import com.fasterxml.jackson.databind.ObjectMapper
import com.zaxxer.hikari.HikariDataSource
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalManagementPort
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.Base64
import javax.sql.DataSource

/**
 * Readiness is what the blue/green switch and the container healthcheck ask: it answers without a token on the management
 * port, includes the database, and is not reachable through the public application port.
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(IdentityPostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class ReadinessPostgresIntegrationTest
    @Autowired
    constructor(
        private val dataSource: DataSource,
        private val json: ObjectMapper,
    ) {
        @LocalServerPort
        private var appPort = 0

        @LocalManagementPort
        private var managementPort = 0

        private val http = HttpClient.newHttpClient()

        @Test fun `readiness is open on the management port and not on the application port`() {
            val ready = get(managementPort, "/actuator/health/readiness")
            assertEquals(200, ready.statusCode(), ready.body())
            assertEquals("UP", json.readTree(ready.body())["status"].asText())
            // The probe names no component or detail: show-details stays off.
            assertFalse(ready.body().contains("components"), ready.body())

            for (path in listOf("/actuator/health/readiness", "/actuator/health", "/actuator/info")) {
                val onApp = get(appPort, path)
                assertEquals(401, onApp.statusCode(), "$path on the application port: ${onApp.body()}")
                assertFalse(onApp.body().contains("UP"), onApp.body())
            }
        }

        @Test fun `only health is exposed on the management port`() {
            for (path in listOf("/actuator/env", "/actuator/beans", "/actuator/metrics")) {
                val response = get(managementPort, path)
                assertTrue(response.statusCode() in setOf(401, 404), "$path: ${response.statusCode()} ${response.body()}")
            }
        }

        @Test
        @DirtiesContext
        fun `readiness goes DOWN when the database cannot be reached`() {
            assertEquals(200, get(managementPort, "/actuator/health/readiness").statusCode())
            (dataSource as HikariDataSource).close()
            val down = get(managementPort, "/actuator/health/readiness")
            assertEquals(503, down.statusCode(), down.body())
            assertEquals("DOWN", json.readTree(down.body())["status"].asText())
        }

        private fun get(
            port: Int,
            path: String,
        ): HttpResponse<String> =
            http.send(
                HttpRequest.newBuilder(URI.create("http://127.0.0.1:$port$path")).GET().build(),
                HttpResponse.BodyHandlers.ofString(),
            )

        companion object {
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
            }
        }
    }
