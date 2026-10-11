package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.shared.testing.GuestDeviceCookieTestAdapters
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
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
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RestController
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

/**
 * A path the Spring Security firewall rejects, such as `//` left by empty ids, served by a real Tomcat (MockMvc
 * normalizes the slashes away): the shared `NOT_FOUND` envelope instead of Spring's default error body.
 */
@Tag("integration")
@SpringBootTest(classes = [ApiRejectedPathTest.Application::class], webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiRejectedPathTest {
    @LocalServerPort
    private var port = 0

    private val http = HttpClient.newHttpClient()
    private val json = jacksonObjectMapper()

    @Test fun `empty path ids answer the API envelope, signed in or not`() {
        for (token in listOf(VALID_TOKEN, null)) {
            val response = post("/api/booking/accommodations/acc-1/bookings//rooms//check-in", token)
            assertEquals(404, response.statusCode(), response.body())
            assertEquals(
                "application/json",
                response
                    .headers()
                    .firstValue("Content-Type")
                    .orElse("")
                    .substringBefore(';'),
            )
            val body = json.readTree(response.body())
            assertEquals(setOf("code", "message"), body.fieldNames().asSequence().toSet())
            assertEquals("NOT_FOUND", body["code"].asText())
        }
    }

    @Test fun `filled path ids still reach the route`() {
        val response = post("/api/booking/accommodations/acc-1/bookings/b-1/rooms/r-1/check-in", VALID_TOKEN)
        assertEquals(200, response.statusCode(), response.body())
        assertEquals("b-1/r-1", response.body())
    }

    private fun post(
        path: String,
        token: String?,
    ): HttpResponse<String> {
        val request =
            HttpRequest
                .newBuilder(URI.create("http://127.0.0.1:$port$path"))
                .apply { if (token != null) header("Authorization", "Bearer $token") }
                .POST(HttpRequest.BodyPublishers.noBody())
                .build()
        return http.send(request, HttpResponse.BodyHandlers.ofString())
    }

    /** A plain configuration nested in the test, like [ApiUploadSizeTest.Application], so no component scan finds it. */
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
    @Import(ApiSecurityConfiguration::class, GuestDeviceCookieTestAdapters::class, ApiFallbackExceptionHandler::class, CheckIn::class)
    class Application {
        @Bean
        fun authenticateAccess() =
            object : AuthenticateAccessUseCase {
                override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult {
                    if (query.accessToken != VALID_TOKEN) throw IdentityAuthenticationException()
                    return AuthenticatedIdentityResult("STAFF", "staff-1", "acc-1", null, emptySet(), emptySet())
                }
            }
    }

    @RestController
    class CheckIn {
        @PostMapping("/api/booking/accommodations/{accommodationId}/bookings/{bookingId}/rooms/{bookingRoomId}/check-in")
        fun checkIn(
            @PathVariable accommodationId: String,
            @PathVariable bookingId: String,
            @PathVariable bookingRoomId: String,
        ) = "$bookingId/$bookingRoomId"
    }

    private companion object {
        const val VALID_TOKEN = "valid-token"
    }
}
