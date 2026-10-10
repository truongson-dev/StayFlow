package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.shared.infrastructure.metrics.ClientErrorRateLimiter
import com.diid.stayflow.shared.infrastructure.metrics.ClientErrorTelemetryController
import com.diid.stayflow.shared.infrastructure.metrics.MetricNames
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import com.diid.stayflow.shared.infrastructure.metrics.RequestActivity
import com.diid.stayflow.shared.testing.GuestDeviceCookieTestAdapters
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.autoconfigure.ImportAutoConfiguration
import org.springframework.boot.http.converter.autoconfigure.HttpMessageConvertersAutoConfiguration
import org.springframework.boot.jackson2.autoconfigure.Jackson2AutoConfiguration
import org.springframework.boot.security.autoconfigure.SecurityAutoConfiguration
import org.springframework.boot.security.autoconfigure.web.servlet.SecurityFilterAutoConfiguration
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.boot.tomcat.autoconfigure.servlet.TomcatServletWebServerAutoConfiguration
import org.springframework.boot.webmvc.autoconfigure.DispatcherServletAutoConfiguration
import org.springframework.boot.webmvc.autoconfigure.WebMvcAutoConfiguration
import org.springframework.boot.webmvc.autoconfigure.error.ErrorMvcAutoConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Import
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Clock

/**
 * `POST /api/telemetry/client-errors` through the real API security chain on a real Tomcat: public on purpose, but only
 * for a named app or a signed-in caller, limited per address, counting and nothing else.
 */
@Tag("integration")
@SpringBootTest(classes = [ClientErrorTelemetryTest.Application::class], webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ClientErrorTelemetryTest
    @Autowired
    constructor(
        private val registry: MeterRegistry,
    ) {
        @LocalServerPort
        private var port = 0

        private val http = HttpClient.newHttpClient()
        private val json = jacksonObjectMapper()

        private fun report(
            body: String,
            client: String? = null,
            token: String? = null,
            address: String,
        ): HttpResponse<String> =
            http.send(
                HttpRequest
                    .newBuilder(URI.create("http://127.0.0.1:$port/api/telemetry/client-errors"))
                    .header("Content-Type", "application/json")
                    .header("X-Real-IP", address)
                    .apply {
                        if (client != null) header("X-StayFlow-Client", client)
                        if (token != null) header("Authorization", "Bearer $token")
                    }.POST(HttpRequest.BodyPublishers.ofString(body))
                    .build(),
                HttpResponse.BodyHandlers.ofString(),
            )

        private fun count(
            client: String,
            kind: String,
        ) = registry
            .find(MetricNames.CLIENT_ERRORS)
            .tag("client", client)
            .tag("kind", kind)
            .counter()
            ?.count()

        @Test fun `a named app reports without signing in and gets 204 with no body`() {
            val response = report("""{"kind":"js_error"}""", client = "extension/0.1.13", address = "10.0.0.1")
            assertEquals(204, response.statusCode(), response.body())
            assertEquals("", response.body())
            assertEquals(1.0, count("extension", "js_error"))
        }

        @Test fun `every kind of the contract is accepted`() {
            listOf("js_error", "unhandled_rejection", "render_error", "api_5xx", "network").forEach { kind ->
                assertEquals(204, report("""{"kind":"$kind"}""", client = "pwa/0.1.13", address = "10.0.0.2").statusCode(), kind)
            }
        }

        @Test fun `an unknown kind is 400 and nothing is counted`() {
            val response = report("""{"kind":"stack_trace","message":"free text"}""", client = "console/0.1.13", address = "10.0.0.3")
            assertEquals(400, response.statusCode(), response.body())
            assertEquals("TELEMETRY_KIND_INVALID", json.readTree(response.body())["code"].asText())
            assertNull(count("console", "stack_trace"))
            assertEquals(400, report("{}", client = "console/1", address = "10.0.0.3").statusCode())
        }

        @Test fun `free text next to a valid kind is ignored, never read`() {
            val response =
                report(
                    """{"kind":"network","message":"jane@example.test","url":"https://x"}""",
                    client = "mobile/0.1.13",
                    address = "10.0.0.4",
                )
            assertEquals(204, response.statusCode(), response.body())
            assertEquals(1.0, count("mobile", "network"))
            assertTrue(
                registry.meters.none { meter ->
                    meter.id.tags.any { it.value.contains("jane") || it.value.contains("example.test") }
                },
            )
        }

        @Test fun `an anonymous caller that names no known app is refused`() {
            for (client in listOf(null, "curl/8.0", "other")) {
                val response = report("""{"kind":"js_error"}""", client = client, address = "10.0.0.5")
                assertEquals(403, response.statusCode(), "$client: ${response.body()}")
                assertEquals("TELEMETRY_CLIENT_REQUIRED", json.readTree(response.body())["code"].asText())
            }
        }

        @Test fun `a signed-in caller needs no client header and is counted as other`() {
            val response = report("""{"kind":"render_error"}""", token = VALID_TOKEN, address = "10.0.0.6")
            assertEquals(204, response.statusCode(), response.body())
            assertEquals(1.0, count("other", "render_error"))
        }

        @Test fun `a stale token on the report route does not lose the report, the caller is anonymous there`() {
            val response = report("""{"kind":"api_5xx"}""", client = "pwa/1", token = "expired", address = "10.0.0.7")
            assertEquals(204, response.statusCode(), response.body())
            assertEquals(1.0, count("pwa", "api_5xx"))
        }

        @Test fun `a stale token does not stand in for a client header`() {
            val response = report("""{"kind":"api_5xx"}""", token = "expired", address = "10.0.0.7")
            assertEquals(403, response.statusCode(), response.body())
            assertEquals("TELEMETRY_CLIENT_REQUIRED", json.readTree(response.body())["code"].asText())
        }

        @Test fun `a token that does not verify is still rejected on every other route`() {
            val response =
                http.send(
                    HttpRequest
                        .newBuilder(URI.create("http://127.0.0.1:$port/api/anything"))
                        .header("Authorization", "Bearer expired")
                        .GET()
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
            assertEquals(401, response.statusCode(), response.body())
        }

        @Test fun `one address is limited and told when to come back, others are not affected`() {
            repeat(LIMIT) { assertEquals(204, report("""{"kind":"network"}""", client = "pwa/1", address = "10.0.0.8").statusCode()) }
            val limited = report("""{"kind":"network"}""", client = "pwa/1", address = "10.0.0.8")
            assertEquals(429, limited.statusCode(), limited.body())
            assertTrue(
                limited
                    .headers()
                    .firstValue("Retry-After")
                    .orElse("0")
                    .toLong() in 1..WINDOW_SECONDS,
            )
            assertEquals("TELEMETRY_RATE_LIMITED", json.readTree(limited.body())["code"].asText())
            assertEquals(204, report("""{"kind":"network"}""", client = "pwa/1", address = "10.0.0.9").statusCode())
        }

        @Test fun `a signed-in caller has its own budget by principal, whatever address it comes from`() {
            repeat(LIMIT) {
                assertEquals(204, report("""{"kind":"network"}""", token = SECOND_TOKEN, address = "10.0.1.$it").statusCode())
            }
            val limited = report("""{"kind":"network"}""", token = SECOND_TOKEN, address = "10.0.1.99")
            assertEquals(429, limited.statusCode(), limited.body())
            // The shared address of an office or a carrier is another budget: the signed-in caller does not drain it.
            assertEquals(204, report("""{"kind":"network"}""", client = "pwa/1", address = "10.0.1.0").statusCode())
        }

        @Test fun `an anonymous flood on one address does not stop a signed-in caller behind it`() {
            repeat(LIMIT) { assertEquals(204, report("""{"kind":"network"}""", client = "pwa/1", address = "10.0.2.1").statusCode()) }
            assertEquals(429, report("""{"kind":"network"}""", client = "pwa/1", address = "10.0.2.1").statusCode())
            assertEquals(204, report("""{"kind":"network"}""", token = THIRD_TOKEN, address = "10.0.2.1").statusCode())
        }

        @Test fun `an invalid report spends no budget`() {
            repeat(LIMIT * 2) {
                assertEquals(400, report("""{"kind":"nope"}""", client = "pwa/1", address = "10.0.3.1").statusCode())
                assertEquals(403, report("""{"kind":"network"}""", address = "10.0.3.1").statusCode())
            }
            assertEquals(204, report("""{"kind":"network"}""", client = "pwa/1", address = "10.0.3.1").statusCode())
        }

        @Test fun `the real security chain feeds the usage metrics from a proven principal only`() {
            fun online() =
                registry
                    .find(MetricNames.USERS_ONLINE)
                    .tag("role", "staff")
                    .gauge()
                    ?.value() ?: 0.0

            fun hotelRequests() =
                registry
                    .find(MetricNames.ACCOMMODATION_REQUESTS)
                    .tag("accommodation_id", "acc-1")
                    .counter()
                    ?.count() ?: 0.0
            val before = online()
            val requests = hotelRequests()
            // Nobody proven: an anonymous report and a stale token are not users.
            report("""{"kind":"network"}""", client = "pwa/1", address = "10.0.4.1")
            report("""{"kind":"network"}""", client = "pwa/1", token = "expired", address = "10.0.4.1")
            assertEquals(before, online())
            assertEquals(requests, hotelRequests())
            // A verified staff token is one user online of the hotel it works in, counted per request, not per person.
            repeat(2) { report("""{"kind":"network"}""", token = FOURTH_TOKEN, address = "10.0.4.2") }
            assertEquals(before + 1, online())
            assertEquals(requests + 2, hotelRequests())
            assertEquals(1.0, registry.get(MetricNames.ACCOMMODATIONS_ACTIVE).gauge().value())
        }

        /** A plain configuration nested in the test, like [ApiRejectedPathTest.Application], so no component scan finds it. */
        @Configuration(proxyBeanMethods = false)
        @ImportAutoConfiguration(
            TomcatServletWebServerAutoConfiguration::class,
            DispatcherServletAutoConfiguration::class,
            WebMvcAutoConfiguration::class,
            HttpMessageConvertersAutoConfiguration::class,
            Jackson2AutoConfiguration::class,
            ErrorMvcAutoConfiguration::class,
            SecurityAutoConfiguration::class,
            SecurityFilterAutoConfiguration::class,
        )
        @Import(
            ApiSecurityConfiguration::class,
            GuestDeviceCookieTestAdapters::class,
            ApiFallbackExceptionHandler::class,
            ClientErrorTelemetryController::class,
        )
        class Application {
            @Bean fun meterRegistry(): MeterRegistry = SimpleMeterRegistry()

            @Bean fun operationalMetrics(registry: MeterRegistry) = OperationalMetrics(registry)

            @Bean fun clientErrorRateLimiter() = ClientErrorRateLimiter(Clock.systemUTC(), WINDOW_SECONDS, LIMIT)

            @Bean fun requestActivity(registry: MeterRegistry) = RequestActivity(registry, Clock.systemUTC()) { null }

            @Bean
            fun authenticateAccess() =
                object : AuthenticateAccessUseCase {
                    override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult {
                        val staff = TOKENS[query.accessToken] ?: throw IdentityAuthenticationException()
                        return AuthenticatedIdentityResult("STAFF", staff, "acc-1", null, emptySet(), emptySet())
                    }
                }
        }

        private companion object {
            const val VALID_TOKEN = "valid-token"
            const val SECOND_TOKEN = "second-token"
            const val THIRD_TOKEN = "third-token"
            const val FOURTH_TOKEN = "fourth-token"
            val TOKENS =
                mapOf(VALID_TOKEN to "staff-1", SECOND_TOKEN to "staff-2", THIRD_TOKEN to "staff-3", FOURTH_TOKEN to "staff-4")
            const val LIMIT = 5
            const val WINDOW_SECONDS = 60L
        }
    }
