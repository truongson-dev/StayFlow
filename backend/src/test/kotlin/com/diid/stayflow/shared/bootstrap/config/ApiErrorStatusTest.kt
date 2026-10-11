package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.shared.testing.GuestDeviceCookieTestAdapters
import jakarta.servlet.DispatcherType
import jakarta.servlet.RequestDispatcher
import org.hamcrest.Matchers.allOf
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.autoconfigure.ImportAutoConfiguration
import org.springframework.boot.security.autoconfigure.web.servlet.SecurityFilterAutoConfiguration
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.bind.annotation.RestControllerAdvice

/**
 * B25: a request that fails outside a context handler keeps its real status behind the security chain, while an
 * anonymous request to a protected route is still 401 and a route nobody may call is still 403.
 */
@Tag("integration")
@WebMvcTest(controllers = [ApiErrorStatusTest.Probe::class])
// Registers the security filter for every dispatcher type, ERROR included, exactly as the running application does.
@ImportAutoConfiguration(SecurityFilterAutoConfiguration::class)
@Import(
    ApiSecurityConfiguration::class,
    GuestDeviceCookieTestAdapters::class,
    ApiErrorStatusTest.Probe::class,
    ApiErrorStatusTest.ProbeExceptionHandler::class,
    ApiErrorStatusTest.Identities::class,
)
class ApiErrorStatusTest {
    @Autowired
    private lateinit var mvc: MockMvc

    @Test fun `PMS automation routes reach their controller only with authenticated access`() {
        val path = "/api/pms-automation/accommodations/acc-1/runs/probe/graph"
        signedIn(get(path)).andExpect(status().isOk).andExpect(jsonPath("$.ok").value(true))
        mvc.perform(get(path)).andExpect(status().isUnauthorized)
        mvc.perform(get(path).header("Authorization", "Bearer expired")).andExpect(status().isUnauthorized)
    }

    @Test fun `an unknown route under an authenticated prefix is 404 for a signed-in caller`() {
        signedIn(get("/api/booking/accommodations/acc-1/no-such-route"))
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.code").value("NOT_FOUND"))
            .andExpect(jsonPath("$.params").doesNotExist())
    }

    @Test fun `a wrong method is 405 with the allowed methods`() {
        signedIn(put("/api/booking/probe/json"))
            .andExpect(status().isMethodNotAllowed)
            .andExpect(header().string("Allow", allOf(containsString("GET"), containsString("POST"))))
            .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"))
    }

    @Test fun `an unsupported body type is 415 with the accepted types`() {
        signedIn(post("/api/booking/probe/json").contentType(MediaType.TEXT_PLAIN).content("x"))
            .andExpect(status().isUnsupportedMediaType)
            .andExpect(header().string("Accept", containsString("application/json")))
            .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"))
    }

    @Test fun `an unacceptable response type is 406 and still answered in JSON`() {
        signedIn(get("/api/booking/probe/json").accept(MediaType.TEXT_PLAIN))
            .andExpect(status().isNotAcceptable)
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
            .andExpect(jsonPath("$.code").value("NOT_ACCEPTABLE"))
    }

    @Test fun `an uncaught exception is 500 without its message`() {
        signedIn(get("/api/booking/probe/crash"))
            .andExpect(status().isInternalServerError)
            .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
            .andExpect(content().string(not(containsString("passport"))))
    }

    @Test fun `a context handler keeps priority over the fallback`() {
        signedIn(get("/api/booking/probe/invalid"))
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.code").value("BOOKING_INVALID_INPUT"))
    }

    @Test fun `an anonymous or invalid caller of a protected route is still 401`() {
        for (request in listOf(get("/api/booking/probe/crash"), get("/api/booking/accommodations/acc-1/no-such-route"))) {
            mvc
                .perform(request)
                .andExpect(status().isUnauthorized)
                .andExpect(jsonPath("$.code").value("AUTHENTICATION_FAILED"))
        }
        mvc
            .perform(get("/api/booking/probe/crash").header("Authorization", "Bearer expired"))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.code").value("AUTHENTICATION_FAILED"))
    }

    @Test fun `a signed-in caller of a route outside every rule is still 403`() {
        signedIn(get("/api/unknown-context/anything")).andExpect(status().isForbidden)
    }

    @Test fun `the error forward of a failed request keeps its status instead of 401`() {
        mvc
            .perform(
                get("/error").with {
                    it.dispatcherType = DispatcherType.ERROR
                    it.setAttribute(RequestDispatcher.ERROR_STATUS_CODE, 404)
                    it.setAttribute(RequestDispatcher.ERROR_REQUEST_URI, "/api/booking/no-such-route")
                    it
                },
            ).andExpect(status().isNotFound)
    }

    private fun signedIn(request: MockHttpServletRequestBuilder): ResultActions =
        mvc.perform(request.header("Authorization", "Bearer $VALID_TOKEN"))

    @RestController
    class Probe {
        @GetMapping("/api/pms-automation/accommodations/acc-1/runs/probe/graph")
        fun navigation() = mapOf("ok" to true)

        @GetMapping("/api/booking/probe/crash")
        fun crash(): String = throw IllegalStateException("guest passport 0123")

        @GetMapping("/api/booking/probe/invalid")
        fun invalid(): String = throw IllegalArgumentException("rejected")

        @PostMapping("/api/booking/probe/json", consumes = [MediaType.APPLICATION_JSON_VALUE])
        fun accept(
            @RequestBody body: Map<String, Any>,
        ) = body

        @GetMapping("/api/booking/probe/json", produces = [MediaType.APPLICATION_JSON_VALUE])
        fun json() = mapOf("ok" to true)
    }

    /** Stands in for a context handler: scoped to its controllers and ordered like every context advice. */
    @Order(Ordered.LOWEST_PRECEDENCE - 1)
    @RestControllerAdvice(assignableTypes = [Probe::class])
    class ProbeExceptionHandler {
        @ExceptionHandler(IllegalArgumentException::class)
        fun invalid() = ResponseEntity.badRequest().body(ApiFailureResponse("BOOKING_INVALID_INPUT", "Invalid booking input"))
    }

    @TestConfiguration(proxyBeanMethods = false)
    class Identities {
        @Bean
        fun authenticateAccess() =
            object : AuthenticateAccessUseCase {
                override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult {
                    if (query.accessToken != VALID_TOKEN) throw IdentityAuthenticationException()
                    return AuthenticatedIdentityResult("STAFF", "staff-1", "acc-1", null, emptySet(), emptySet())
                }
            }
    }

    private companion object {
        const val VALID_TOKEN = "valid-token"
    }
}
