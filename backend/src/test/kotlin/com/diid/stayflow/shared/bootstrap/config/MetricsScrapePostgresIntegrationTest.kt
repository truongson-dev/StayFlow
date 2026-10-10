package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.IdentityPostgresIntegrationTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalManagementPort
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.Base64

/**
 * The Prometheus scrape of the whole application: served only on the private management port, tagged with the service
 * and its blue/green color, and carrying every series of the metrics contract.
 */
@Tag("integration")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(IdentityPostgresIntegrationTest.TestAdapters::class, MetricsScrapePostgresIntegrationTest.Failing::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class MetricsScrapePostgresIntegrationTest {
    @LocalServerPort
    private var appPort = 0

    @LocalManagementPort
    private var managementPort = 0

    private val http = HttpClient.newHttpClient()

    /** A public route that fails, so a 5xx goes through the real MVC pipeline, handlers and observation. */
    @RestController
    class Failing {
        @GetMapping("/api/guest/public/accommodations/metrics-failure")
        fun fail(): String = throw UnsupportedOperationException("boom")
    }

    @Test fun `the scrape is served on the management port with the service and color on every series`() {
        val scrape = get(managementPort, "/actuator/prometheus")
        assertEquals(200, scrape.statusCode(), scrape.body())
        assertTrue(
            scrape
                .headers()
                .firstValue("Content-Type")
                .orElse("")
                .startsWith("text/plain"),
            scrape.headers().toString(),
        )
        val series = scrape.body().lines().filter { it.isNotBlank() && !it.startsWith("#") }
        assertTrue(series.isNotEmpty())
        val untagged = series.filterNot { it.contains("application=\"stayflow\"") && it.contains("color=\"green\"") }
        assertEquals(emptyList<String>(), untagged)
    }

    @Test fun `the application port never serves the scrape`() {
        for (path in listOf("/actuator/prometheus", "/actuator", "/prometheus")) {
            val response = get(appPort, path)
            assertTrue(response.statusCode() in setOf(401, 404), "$path: ${response.statusCode()}")
            assertFalse(response.body().contains("jvm_memory"), response.body())
        }
    }

    @Test fun `the management port never serves the application api, so nothing posted there is counted`() {
        val before = clientErrorLines()
        val posted =
            http.send(
                HttpRequest
                    .newBuilder(URI.create("http://127.0.0.1:$managementPort/api/telemetry/client-errors"))
                    .header("Content-Type", "application/json")
                    .header("X-StayFlow-Client", "console/0.1.13")
                    .POST(HttpRequest.BodyPublishers.ofString("""{"kind":"js_error"}"""))
                    .build(),
                HttpResponse.BodyHandlers.ofString(),
            )
        assertEquals(404, posted.statusCode(), posted.body())
        for (path in listOf("/api/authentication/me", "/api/guest/public/accommodations/metrics-failure", "/api/anything")) {
            val response = get(managementPort, path)
            assertTrue(response.statusCode() in setOf(401, 404), "$path: ${response.statusCode()}")
            assertFalse(response.body().contains("boom"), response.body())
        }
        assertEquals(before, clientErrorLines())
    }

    @Test fun `a server error is counted by exception and calling app through the real request pipeline`() {
        val failed = get(appPort, "/api/guest/public/accommodations/metrics-failure", client = "mobile/0.1.13")
        assertEquals(500, failed.statusCode(), failed.body())
        val body = get(managementPort, "/actuator/prometheus").body()
        assertTrue(
            body.contains(
                "stayflow_exceptions_total{application=\"stayflow\",client=\"mobile\",color=\"green\",exception=\"UnsupportedOperationException\"} 1.0",
            ),
            body.lines().filter { it.startsWith("stayflow_exceptions") }.toString(),
        )
    }

    @Test fun `the management port still serves only health and the scrape`() {
        for (path in listOf("/actuator/metrics", "/actuator/env", "/actuator/beans", "/actuator/loggers")) {
            val response = get(managementPort, path)
            assertTrue(response.statusCode() in setOf(401, 404), "$path: ${response.statusCode()}")
        }
    }

    @Test fun `the runtime binders of the contract are on`() {
        val body = get(managementPort, "/actuator/prometheus").body()
        for (name in listOf(
            "jvm_memory_used_bytes",
            "jvm_threads_live_threads",
            "process_cpu_usage",
            "hikaricp_connections_active",
            "tomcat_threads_busy_threads",
            "logback_events_total",
        )) {
            assertTrue(body.contains("\n$name{") || body.startsWith("$name{") || body.contains("\n$name "), "missing $name")
        }
        assertTrue(body.lines().any { it.startsWith("jvm_gc_") }, "no GC series")
    }

    @Test fun `every business series of the contract is exposed from the start`() {
        val body = get(managementPort, "/actuator/prometheus").body()
        val expected =
            listOf(
                "stayflow_sse_connections{application=\"stayflow\",color=\"green\",stream=\"notification\"}",
                "stayflow_sse_connections{application=\"stayflow\",color=\"green\",stream=\"checkin_handoff\"}",
                "stayflow_voice_rooms_active{",
                "stayflow_accommodations_active{",
                "stayflow_users_online{application=\"stayflow\",color=\"green\",role=\"owner\"}",
                "stayflow_users_online{application=\"stayflow\",color=\"green\",role=\"guest\"}",
                "stayflow_checkins_total{",
                "stayflow_checkouts_total{",
                "stayflow_tasks_open{application=\"stayflow\",color=\"green\",state=\"broadcasted\"}",
                "stayflow_tasks_open{application=\"stayflow\",color=\"green\",state=\"force_assigned\"}",
                "stayflow_tasks_sla_overdue{",
                "stayflow_push_deliveries_total{application=\"stayflow\",channel=\"fcm\",color=\"green\",result=\"delivered\"}",
                "stayflow_push_deliveries_total{application=\"stayflow\",channel=\"webpush\",color=\"green\",result=\"failed\"}",
                "stayflow_push_deliveries_total{application=\"stayflow\",channel=\"apns_ptt\",color=\"green\",result=\"delivered\"}",
                "stayflow_mail_deliveries_total{application=\"stayflow\",color=\"green\",result=\"sent\"}",
                "stayflow_chat_messages_total{application=\"stayflow\",color=\"green\",sender=\"guest\"}",
            )
        for (series in expected) {
            assertTrue(
                body.contains(series),
                "missing $series in:\n${body.lines().filter { it.startsWith("stayflow_") }.joinToString("\n")}",
            )
        }
    }

    @Test fun `request latency is a histogram with the contract buckets and names the calling app, never its version`() {
        get(appPort, "/api/authentication/me", client = "extension/0.1.13")
        get(appPort, "/api/authentication/me", client = "Mozilla/5.0")
        get(appPort, "/api/authentication/me")
        val lines =
            get(
                managementPort,
                "/actuator/prometheus",
            ).body().lines().filter { it.startsWith("http_server_requests_seconds_bucket") }
        for (bound in listOf("0.05", "0.1", "0.25", "0.5", "1.0", "2.5", "5.0", "10.0")) {
            assertTrue(
                lines.any { it.contains("client=\"extension\"") && it.contains("le=\"$bound\"") },
                "no bucket le=$bound for the extension",
            )
        }
        assertTrue(lines.any { it.contains("client=\"other\"") })
        assertTrue(lines.any { it.contains("uri=") && it.contains("method=\"GET\"") && it.contains("outcome=") && it.contains("status=") })
        assertFalse(lines.any { it.contains("0.1.13") || it.contains("Mozilla") })
    }

    @Test fun `a client error report is counted per app and kind through the public endpoint`() {
        val posted =
            http.send(
                HttpRequest
                    .newBuilder(URI.create("http://127.0.0.1:$appPort/api/telemetry/client-errors"))
                    .header("Content-Type", "application/json")
                    .header("X-StayFlow-Client", "console/0.1.13")
                    .POST(HttpRequest.BodyPublishers.ofString("""{"kind":"render_error"}"""))
                    .build(),
                HttpResponse.BodyHandlers.ofString(),
            )
        assertEquals(204, posted.statusCode(), posted.body())
        val body = get(managementPort, "/actuator/prometheus").body()
        assertTrue(
            body.contains(
                "stayflow_client_errors_total{application=\"stayflow\",client=\"console\",color=\"green\",kind=\"render_error\"} 1.0",
            ),
            body
                .lines()
                .filter {
                    it.startsWith("stayflow_client")
                }.toString(),
        )
    }

    private fun clientErrorLines() =
        get(managementPort, "/actuator/prometheus").body().lines().filter { it.startsWith("stayflow_client_errors_total") }

    private fun get(
        port: Int,
        path: String,
        client: String? = null,
    ): HttpResponse<String> =
        http.send(
            HttpRequest
                .newBuilder(URI.create("http://127.0.0.1:$port$path"))
                .apply { if (client != null) header("X-StayFlow-Client", client) }
                .GET()
                .build(),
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
            registry.add("STAYFLOW_COLOR") { "green" }
        }
    }
}
