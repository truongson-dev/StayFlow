package com.diid.stayflow.analytic.adapter.inbound

import com.diid.stayflow.analytic.adapter.inbound.web.ProcessStepController
import com.diid.stayflow.analytic.adapter.inbound.web.exception.AnalyticExceptionHandler
import com.diid.stayflow.analytic.application.port.inbound.AbandonGuestCheckoutAttemptUseCase
import com.diid.stayflow.analytic.application.port.inbound.OpenProcessCaseUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordProcessStepUseCase
import com.diid.stayflow.analytic.application.result.AbandonedGuestCheckoutAttemptResult
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.result.OpenedProcessCaseResult
import com.diid.stayflow.analytic.application.result.RecordedProcessStepResult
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
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.time.Instant

/** Real HTTP security, validation and error contract; the services' own rules are proved in their tests. */
@Tag("integration")
@WebMvcTest(controllers = [ProcessStepController::class])
@ImportAutoConfiguration(SecurityFilterAutoConfiguration::class)
@Import(
    ApiSecurityConfiguration::class,
    GuestDeviceCookieTestAdapters::class,
    AnalyticExceptionHandler::class,
    ProcessStepWebTest.Adapters::class,
)
class ProcessStepWebTest {
    @Autowired private lateinit var mvc: MockMvc

    private fun send(
        path: String,
        accommodation: String,
        body: String,
        token: String? = "valid",
    ): ResultActions =
        mvc.perform(
            post(path, accommodation)
                .apply { token?.let { header("Authorization", "Bearer $it") } }
                .contentType(MediaType.APPLICATION_JSON)
                .content(body),
        )

    @Test fun `anonymous callers can neither open a case nor report a step`() {
        send(OPEN, "hotel", OPEN_BODY, token = null).andExpect(status().isUnauthorized)
        send(STEP, "hotel", STEP_BODY, token = null).andExpect(status().isUnauthorized)
        send(OPEN, "hotel", OPEN_BODY, token = "invalid").andExpect(status().isUnauthorized)
    }

    @Test fun `opening a case answers created with its version, id and moment`() {
        send(OPEN, "hotel", OPEN_BODY)
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.processId").value("Process_CheckIn"))
            .andExpect(jsonPath("$.version").value(3))
            .andExpect(jsonPath("$.caseId").value("case-1"))
            .andExpect(jsonPath("$.openedAt").value("2026-10-10T00:00:00Z"))
    }

    @Test fun `a step answers ok whether it was applied or a replay`() {
        send(STEP, "hotel", STEP_BODY)
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.applied").value(true))
            .andExpect(jsonPath("$.clientSeq").value(7))
            .andExpect(jsonPath("$.caseId").value("case-1"))
        send(STEP, "hotel", STEP_BODY.replace("\"clientSeq\":7", "\"clientSeq\":8"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.applied").value(false))
    }

    @Test fun `abandoning an attempt answers ok whether it ended the case or found it settled`() {
        send(ABANDON, "hotel", ABANDON_BODY)
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.abandoned").value(true))
            .andExpect(jsonPath("$.caseId").value("case-1"))
        send(ABANDON, "settled", ABANDON_BODY).andExpect(status().isOk).andExpect(jsonPath("$.abandoned").value(false))
        send(ABANDON, "hotel", ABANDON_BODY, token = null).andExpect(status().isUnauthorized)
        send(ABANDON, "forbidden", ABANDON_BODY).andExpect(status().isForbidden).andExpect(jsonPath("$.code").value("ANALYTIC_FORBIDDEN"))
        send(ABANDON, "hotel", """{"processId":"Process_Checkout"}""").andExpect(status().isBadRequest)
    }

    @Test fun `domain failures keep their status and code`() {
        send(STEP, "forbidden", STEP_BODY).andExpect(status().isForbidden).andExpect(jsonPath("$.code").value("ANALYTIC_FORBIDDEN"))
        send(
            STEP,
            "missing",
            STEP_BODY,
        ).andExpect(status().isNotFound).andExpect(jsonPath("$.code").value("ANALYTIC_PROCESS_CASE_NOT_FOUND"))
        send(STEP, "conflict", STEP_BODY).andExpect(status().isConflict).andExpect(jsonPath("$.code").value("ANALYTIC_CONFLICT"))
        send(OPEN, "invalid", OPEN_BODY).andExpect(status().isBadRequest).andExpect(jsonPath("$.code").value("ANALYTIC_INVALID_INPUT"))
    }

    @Test fun `malformed bodies return the analytic input contract`() {
        send(OPEN, "hotel", """{"processId":"Process_CheckIn"}""").andExpect(status().isBadRequest)
        send(OPEN, "hotel", """{"processId":"Process_CheckIn","subject":{"type":"BOOKING"}}""").andExpect(status().isBadRequest)
        send(STEP, "hotel", """{"processId":"Process_CheckIn","lifecycle":"START","clientSeq":1}""")
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.code").value("ANALYTIC_INVALID_INPUT"))
        send(STEP, "hotel", STEP_BODY.replace("\"clientSeq\":7", "\"clientSeq\":\"seven\"")).andExpect(status().isBadRequest)
        send(STEP, "hotel", "not json").andExpect(status().isBadRequest)
    }

    @TestConfiguration(proxyBeanMethods = false)
    class Adapters {
        @Bean fun authenticateAccess() =
            object : AuthenticateAccessUseCase {
                override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult {
                    if (query.accessToken != "valid") throw IdentityAuthenticationException()
                    return AuthenticatedIdentityResult("STAFF", "receptionist", "hotel", null, emptySet(), emptySet())
                }
            }

        @Bean fun openCase() =
            OpenProcessCaseUseCase {
                if (it.accommodationId == "invalid") {
                    throw AnalyticOperationException("ANALYTIC_INVALID_INPUT", AnalyticOperationFailureKind.INVALID_INPUT, "Invalid")
                }
                check(it.processId == "Process_CheckIn" && it.subjectType == "BOOKING" && it.subjectId == "booking-1")
                OpenedProcessCaseResult(it.processId, 3, "case-1", Instant.parse("2026-10-10T00:00:00Z"))
            }

        @Bean fun abandonAttempt() =
            AbandonGuestCheckoutAttemptUseCase {
                if (it.accommodationId == "forbidden") {
                    throw AnalyticOperationException("ANALYTIC_FORBIDDEN", AnalyticOperationFailureKind.FORBIDDEN, "Forbidden")
                }
                check(
                    it.caseId == "case-1" &&
                        it.processId == "Process_Checkout" &&
                        it.reason == "guest_cancelled" &&
                        it.clientElapsedMs == 900L,
                )
                AbandonedGuestCheckoutAttemptResult(it.processId, it.caseId, abandoned = it.accommodationId != "settled")
            }

        @Bean fun recordStep() =
            RecordProcessStepUseCase {
                when (it.accommodationId) {
                    "forbidden" -> {
                        throw AnalyticOperationException("ANALYTIC_FORBIDDEN", AnalyticOperationFailureKind.FORBIDDEN, "Forbidden")
                    }

                    "missing" -> {
                        throw AnalyticOperationException(
                            "ANALYTIC_PROCESS_CASE_NOT_FOUND",
                            AnalyticOperationFailureKind.NOT_FOUND,
                            "Process case not found",
                        )
                    }

                    "conflict" -> {
                        throw AnalyticOperationException("ANALYTIC_CONFLICT", AnalyticOperationFailureKind.CONFLICT, "Conflict")
                    }
                }
                check(
                    it.caseId == "case-1" && it.elementId == "Task_ClassifyGuestFlow" && it.lifecycle == "START" &&
                        it.clientElapsedMs == 1500L,
                )
                RecordedProcessStepResult(it.processId, it.caseId, checkNotNull(it.clientSeq), applied = it.clientSeq == 7L)
            }
    }

    private companion object {
        const val OPEN = "/api/analytic/accommodations/{accommodationId}/process-cases"
        const val STEP = "/api/analytic/accommodations/{accommodationId}/process-cases/case-1/steps"
        const val ABANDON = "/api/analytic/accommodations/{accommodationId}/process-cases/case-1/abandon"
        const val ABANDON_BODY = """{"processId":"Process_Checkout","reason":"guest_cancelled","clientElapsedMs":900}"""
        const val OPEN_BODY = """{"processId":"Process_CheckIn","subject":{"type":"BOOKING","id":"booking-1"}}"""
        const val STEP_BODY =
            """{"processId":"Process_CheckIn","elementId":"Task_ClassifyGuestFlow","lifecycle":"START","clientSeq":7,"clientElapsedMs":1500}"""
    }
}
