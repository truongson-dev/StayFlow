package com.diid.stayflow.analytic.adapter.inbound.web.exception

import com.diid.stayflow.analytic.adapter.inbound.web.AnalyticController
import com.diid.stayflow.analytic.adapter.inbound.web.InternalAnalyticController
import com.diid.stayflow.analytic.adapter.inbound.web.ProcessCaseController
import com.diid.stayflow.analytic.adapter.inbound.web.ProcessEventRecoveryController
import com.diid.stayflow.analytic.adapter.inbound.web.ProcessLoadController
import com.diid.stayflow.analytic.adapter.inbound.web.ProcessReportController
import com.diid.stayflow.analytic.adapter.inbound.web.ProcessStepController
import com.diid.stayflow.analytic.adapter.inbound.web.ProcessWorkforceController
import com.diid.stayflow.analytic.adapter.inbound.web.response.AnalyticErrorResponse
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(
    assignableTypes = [
        AnalyticController::class,
        InternalAnalyticController::class,
        ProcessEventRecoveryController::class,
        ProcessCaseController::class,
        ProcessStepController::class,
        ProcessLoadController::class,
        ProcessReportController::class,
        ProcessWorkforceController::class,
    ],
)
class AnalyticExceptionHandler {
    @ExceptionHandler(AnalyticOperationException::class)
    fun operation(failure: AnalyticOperationException): ResponseEntity<AnalyticErrorResponse> {
        val status =
            when (failure.kind) {
                AnalyticOperationFailureKind.INVALID_INPUT -> 400
                AnalyticOperationFailureKind.UNAUTHENTICATED -> 401
                AnalyticOperationFailureKind.FORBIDDEN -> 403
                AnalyticOperationFailureKind.NOT_FOUND -> 404
                AnalyticOperationFailureKind.CONFLICT -> 409
                AnalyticOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity
            .status(status)
            .body(AnalyticErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException::class, HttpMessageNotReadableException::class)
    fun malformed(failure: Exception) =
        ResponseEntity.badRequest().body(AnalyticErrorResponse("ANALYTIC_INVALID_INPUT", "Request is invalid", invalidField(failure)))

    /** Names the rejected request field when Spring or Jackson reports one. */
    private fun invalidField(failure: Exception): Map<String, Any>? =
        when (failure) {
            is MethodArgumentTypeMismatchException -> failure.name
            is HttpMessageNotReadableException -> (failure.cause as? JsonMappingException)?.fieldPath()
            else -> null
        }?.takeIf { it.isNotBlank() }?.let { mapOf("field" to it) }

    private fun JsonMappingException.fieldPath() = path.mapNotNull { it.fieldName }.joinToString(".")
}
