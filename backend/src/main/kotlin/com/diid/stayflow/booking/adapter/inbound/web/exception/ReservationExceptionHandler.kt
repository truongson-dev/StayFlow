package com.diid.stayflow.booking.adapter.inbound.web.exception

import com.diid.stayflow.booking.adapter.inbound.web.ReservationController
import com.diid.stayflow.booking.adapter.inbound.web.response.ReservationErrorResponse
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.booking.application.result.ReservationOperationFailureKind
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(assignableTypes = [ReservationController::class])
class ReservationExceptionHandler {
    @ExceptionHandler(ReservationOperationException::class)
    fun operation(failure: ReservationOperationException): ResponseEntity<ReservationErrorResponse> {
        val status =
            when (failure.kind) {
                ReservationOperationFailureKind.INVALID_INPUT -> 400
                ReservationOperationFailureKind.UNAUTHENTICATED -> 401
                ReservationOperationFailureKind.FORBIDDEN -> 403
                ReservationOperationFailureKind.NOT_FOUND -> 404
                ReservationOperationFailureKind.CONFLICT -> 409
                ReservationOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity
            .status(status)
            .body(ReservationErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<ReservationErrorResponse> =
        ResponseEntity
            .badRequest()
            .body(ReservationErrorResponse("RESERVATION_INVALID_INPUT", "Request is invalid", invalidField(failure)))

    /** Names the rejected request field when Spring or Jackson reports one. */
    private fun invalidField(failure: Exception): Map<String, Any>? =
        when (failure) {
            is MethodArgumentTypeMismatchException -> failure.name
            is MissingServletRequestParameterException -> failure.parameterName
            is HttpMessageNotReadableException -> (failure.cause as? JsonMappingException)?.fieldPath()
            else -> null
        }?.takeIf { it.isNotBlank() }?.let { mapOf("field" to it) }

    private fun JsonMappingException.fieldPath() = path.mapNotNull { it.fieldName }.joinToString(".")
}
