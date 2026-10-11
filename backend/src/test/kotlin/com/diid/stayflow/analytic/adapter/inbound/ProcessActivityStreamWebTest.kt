package com.diid.stayflow.analytic.adapter.inbound

import com.diid.stayflow.analytic.adapter.inbound.web.AnalyticController
import com.diid.stayflow.analytic.adapter.inbound.web.exception.AnalyticExceptionHandler
import com.diid.stayflow.analytic.application.port.inbound.ListProcessMapsUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReadProcessMapUseCase
import com.diid.stayflow.analytic.application.port.inbound.StartGuestServiceRequestUseCase
import com.diid.stayflow.analytic.application.port.inbound.WatchProcessActivityUseCase
import com.diid.stayflow.analytic.domain.model.ProcessActivity
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.shared.bootstrap.config.ApiSecurityConfiguration
import com.diid.stayflow.shared.testing.GuestDeviceCookieTestAdapters
import org.hamcrest.Matchers.containsString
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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.request
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

/**
 * R7-android-02: the process activity stream behind the real security chain. A stream that ends before its first
 * event (DiFlow switched off or unreachable) completes on an ASYNC dispatch; that dispatch must keep the signed-in
 * request's 200 instead of being denied as anonymous and answered with a 401 the app reads as an expired session.
 */
@Tag("integration")
@WebMvcTest(controllers = [AnalyticController::class])
// Registers the security filter for every dispatcher type, ASYNC included, exactly as the running application does.
@ImportAutoConfiguration(SecurityFilterAutoConfiguration::class)
@Import(
    ApiSecurityConfiguration::class,
    GuestDeviceCookieTestAdapters::class,
    AnalyticExceptionHandler::class,
    ProcessActivityStreamWebTest.Adapters::class,
)
class ProcessActivityStreamWebTest {
    @Autowired
    private lateinit var mvc: MockMvc

    @Test fun `a stream DiFlow ends at once still answers the signed-in caller with 200`() {
        val opened =
            mvc
                .perform(
                    get(STREAM_PATH, "acc-1", ENDED).header("Authorization", "Bearer $VALID_TOKEN").accept(MediaType.TEXT_EVENT_STREAM),
                ).andExpect(request().asyncStarted())
                .andReturn()
        mvc
            .perform(asyncDispatch(opened))
            .andExpect(status().isOk)
            .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_EVENT_STREAM))
    }

    @Test fun `a stream that sent activity before ending keeps its events and status`() {
        val opened =
            mvc
                .perform(get(STREAM_PATH, "acc-1", LIVE).header("Authorization", "Bearer $VALID_TOKEN").accept(MediaType.TEXT_EVENT_STREAM))
                .andExpect(request().asyncStarted())
                .andReturn()
        mvc
            .perform(asyncDispatch(opened))
            .andExpect(status().isOk)
            .andExpect(content().string(containsString("event:activity")))
    }

    @Test fun `an anonymous or invalid caller of the stream is still 401`() {
        mvc
            .perform(get(STREAM_PATH, "acc-1", ENDED).accept(MediaType.TEXT_EVENT_STREAM))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.code").value("AUTHENTICATION_FAILED"))
        mvc
            .perform(get(STREAM_PATH, "acc-1", ENDED).header("Authorization", "Bearer expired").accept(MediaType.TEXT_EVENT_STREAM))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.code").value("AUTHENTICATION_FAILED"))
    }

    @TestConfiguration(proxyBeanMethods = false)
    class Adapters {
        @Bean
        fun authenticateAccess() =
            object : AuthenticateAccessUseCase {
                override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult {
                    if (query.accessToken != VALID_TOKEN) throw IdentityAuthenticationException()
                    return AuthenticatedIdentityResult("STAFF", "manager-1", "acc-1", null, emptySet(), emptySet())
                }
            }

        /** [ENDED] behaves like DiFlow off or unreachable: the watch is lost before anything is sent. */
        @Bean
        fun watchProcessActivity() =
            WatchProcessActivityUseCase { query, sink ->
                if (query.processId == LIVE) sink.send(ProcessActivity(mapOf("Task_Serve" to 1), emptyList()))
                sink.close()
            }

        @Bean fun startGuestServiceRequest() = StartGuestServiceRequestUseCase { error("Not used") }

        @Bean fun listProcessMaps() = ListProcessMapsUseCase { error("Not used") }

        @Bean fun readProcessMap() = ReadProcessMapUseCase { error("Not used") }
    }

    private companion object {
        const val VALID_TOKEN = "valid-token"
        const val STREAM_PATH = "/api/analytic/accommodations/{accommodationId}/process-maps/{processId}/stream"
        const val ENDED = "Process_Ended"
        const val LIVE = "Process_Live"
    }
}
