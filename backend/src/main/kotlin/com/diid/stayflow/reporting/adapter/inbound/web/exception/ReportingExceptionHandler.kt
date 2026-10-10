package com.diid.stayflow.reporting.adapter.inbound.web.exception

import com.diid.stayflow.reporting.adapter.inbound.web.response.ReportingErrorResponse
import com.diid.stayflow.reporting.application.result.ReportingOperationException
import com.diid.stayflow.reporting.application.result.ReportingOperationFailureKind
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.reporting.adapter.inbound.web"])
class ReportingExceptionHandler {
    @ExceptionHandler(ReportingOperationException::class)
    fun operation(failure: ReportingOperationException): ResponseEntity<ReportingErrorResponse> {
        val status =
            when (failure.kind) {
                ReportingOperationFailureKind.INVALID_INPUT -> 400
                ReportingOperationFailureKind.UNAUTHENTICATED -> 401
                ReportingOperationFailureKind.FORBIDDEN -> 403
                ReportingOperationFailureKind.NOT_FOUND -> 404
                ReportingOperationFailureKind.CONFLICT -> 409
                ReportingOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity
            .status(status)
            .body(ReportingErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    /** Reports only read; a constraint failure means a concurrent write elsewhere, so the caller retries. */
    @ExceptionHandler(DataIntegrityViolationException::class)
    fun constraint() = ResponseEntity.status(409).body(ReportingErrorResponse("REPORTING_CONFLICT", "Data changed concurrently; retry"))

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<ReportingErrorResponse> {
        val field =
            when (failure) {
                is MethodArgumentTypeMismatchException -> {
                    failure.name
                }

                is MissingServletRequestParameterException -> {
                    failure.parameterName
                }

                is HttpMessageNotReadableException -> {
                    (failure.cause as? JsonMappingException)
                        ?.path
                        ?.mapNotNull { it.fieldName }
                        ?.joinToString(
                            ".",
                        )
                }

                else -> {
                    null
                }
            }?.takeIf { it.isNotBlank() }
        return ResponseEntity.badRequest().body(
            ReportingErrorResponse("REPORTING_INVALID_INPUT", "Request is invalid", field?.let { mapOf("field" to it) }),
        )
    }
}
