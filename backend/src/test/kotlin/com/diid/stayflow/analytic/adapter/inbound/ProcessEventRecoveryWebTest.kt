package com.diid.stayflow.analytic.adapter.inbound

import com.diid.stayflow.analytic.adapter.inbound.web.ProcessEventRecoveryController
import com.diid.stayflow.analytic.adapter.inbound.web.exception.AnalyticExceptionHandler
import com.diid.stayflow.analytic.application.port.inbound.ListRejectedProcessEventsUseCase
import com.diid.stayflow.analytic.application.port.inbound.RetryRejectedProcessEventUseCase
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.shared.bootstrap.config.ApiSecurityConfiguration
import com.diid.stayflow.shared.testing.GuestDeviceCookieTestAdapters
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.autoconfigure.ImportAutoConfiguration
import org.springframework.boot.security.autoconfigure.web.servlet.SecurityFilterAutoConfiguration
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

/** Real HTTP security and error contract; service/DB tests separately prove authorization and atomic retry. */
@Tag("integration")
@WebMvcTest(controllers = [ProcessEventRecoveryController::class])
@ImportAutoConfiguration(SecurityFilterAutoConfiguration::class)
@Import(
    ApiSecurityConfiguration::class,
    GuestDeviceCookieTestAdapters::class,
    AnalyticExceptionHandler::class,
    ProcessEventRecoveryWebTest.Adapters::class,
)
class ProcessEventRecoveryWebTest {
    @Autowired private lateinit var mvc: MockMvc

    @Test fun `anonymous callers cannot list or retry delivery failures`() {
        mvc.perform(get(PATH, "hotel")).andExpect(status().isUnauthorized)
        mvc
            .perform(post("$PATH/event/retry", "hotel").contentType(MediaType.APPLICATION_JSON).content(BODY))
            .andExpect(status().isUnauthorized)
    }

    @Test fun `recovery maps domain permission and stale failure errors`() {
        mvc
            .perform(get(PATH, "forbidden").header("Authorization", "Bearer valid"))
            .andExpect(status().isForbidden)
            .andExpect(jsonPath("$.code").value("ANALYTIC_FORBIDDEN"))
        mvc
            .perform(
                post("$PATH/event/retry", "hotel")
                    .header("Authorization", "Bearer valid")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(BODY.replace("mapping repaired", "stale")),
            ).andExpect(status().isConflict)
            .andExpect(jsonPath("$.code").value("ANALYTIC_CONFLICT"))
    }

    @Test fun `malformed recovery coordinates return the analytic input contract`() {
        mvc
            .perform(get(PATH, "hotel").param("limit", "invalid").header("Authorization", "Bearer valid"))
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.code").value("ANALYTIC_INVALID_INPUT"))
        mvc
            .perform(
                post("$PATH/event/retry", "hotel")
                    .header("Authorization", "Bearer valid")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(BODY.replace("2026-10-10T00:00:00Z", "invalid")),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.code").value("ANALYTIC_INVALID_INPUT"))
    }

    @Test fun `successful retry acknowledges queueing with no delivery claim`() {
        mvc
            .perform(
                post("$PATH/event/retry", "hotel")
                    .header("Authorization", "Bearer valid")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(BODY),
            ).andExpect(status().isNoContent)
            .andExpect(content().string(""))
    }

    @TestConfiguration(proxyBeanMethods = false)
    class Adapters {
        @Bean fun authenticateAccess() =
            object : AuthenticateAccessUseCase {
                override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult {
                    if (query.accessToken != "valid") throw IdentityAuthenticationException()
                    return AuthenticatedIdentityResult("STAFF", "manager", "hotel", null, emptySet(), emptySet())
                }
            }

        @Bean fun listFailures() =
            ListRejectedProcessEventsUseCase {
                if (it.accommodationId == "forbidden") {
                    throw AnalyticOperationException("ANALYTIC_FORBIDDEN", AnalyticOperationFailureKind.FORBIDDEN, "Forbidden")
                }
                emptyList()
            }

        @Bean fun retryFailure() =
            RetryRejectedProcessEventUseCase {
                if (it.reason == "stale") {
                    throw AnalyticOperationException("ANALYTIC_CONFLICT", AnalyticOperationFailureKind.CONFLICT, "Reload before retrying")
                }
                check(it.accommodationId == "hotel" && it.eventId == "event")
            }
    }

    private companion object {
        const val PATH = "/api/analytic/accommodations/{accommodationId}/rejected-events"
        const val BODY = """{"expectedFailedAt":"2026-10-10T00:00:00Z","reason":"mapping repaired"}"""
    }
}
