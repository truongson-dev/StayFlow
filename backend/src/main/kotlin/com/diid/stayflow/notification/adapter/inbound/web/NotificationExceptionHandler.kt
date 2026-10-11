package com.diid.stayflow.notification.adapter.inbound.web

import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

/**
 * Keeps RFC 9457 ProblemDetail (`detail`) for existing clients and adds the shared envelope fields:
 * stable `code`, optional flat `params` and English developer `message`.
 */
@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.notification.adapter.inbound.web"])
class NotificationExceptionHandler {
    @ExceptionHandler(NotificationOperationException::class)
    fun handle(failure: NotificationOperationException): ResponseEntity<ProblemDetail> =
        response(failure.kind.name, failure.code, failure.message, failure.params)

    @ExceptionHandler(NotificationFailure::class)
    fun identityFailure(failure: NotificationFailure): ResponseEntity<ProblemDetail> =
        response(failure.kind.name, failure.code, failure.message, failure.params)

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentNotValidException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<ProblemDetail> =
        response("INVALID_INPUT", "NOTIFICATION_INVALID_INPUT", "Request is invalid", invalidField(failure).orEmpty())

    private fun response(
        kind: String,
        code: String,
        detail: String?,
        params: Map<String, Any>,
    ): ResponseEntity<ProblemDetail> {
        val status =
            when (kind) {
                "INVALID_INPUT" -> HttpStatus.BAD_REQUEST
                "UNAUTHENTICATED" -> HttpStatus.UNAUTHORIZED
                "FORBIDDEN" -> HttpStatus.FORBIDDEN
                "NOT_FOUND" -> HttpStatus.NOT_FOUND
                "CONFLICT" -> HttpStatus.CONFLICT
                else -> HttpStatus.SERVICE_UNAVAILABLE
            }
        val message = detail ?: code
        val problem =
            ProblemDetail.forStatusAndDetail(status, message).also {
                it.setProperty("code", code)
                it.setProperty("message", message)
                if (params.isNotEmpty()) it.setProperty("params", params)
            }
        return ResponseEntity.status(status).body(problem)
    }

    /** Names the rejected request field when Spring or Jackson reports one. */
    private fun invalidField(failure: Exception): Map<String, Any>? =
        when (failure) {
            is MethodArgumentNotValidException -> failure.bindingResult.fieldError?.field
            is MethodArgumentTypeMismatchException -> failure.name
            is MissingServletRequestParameterException -> failure.parameterName
            is HttpMessageNotReadableException -> (failure.cause as? JsonMappingException)?.fieldPath()
            else -> null
        }?.takeIf { it.isNotBlank() }?.let { mapOf("field" to it) }

    private fun JsonMappingException.fieldPath() = path.mapNotNull { it.fieldName }.joinToString(".")
}
