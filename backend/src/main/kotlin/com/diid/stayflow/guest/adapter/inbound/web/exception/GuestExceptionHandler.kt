package com.diid.stayflow.guest.adapter.inbound.web.exception

import com.diid.stayflow.guest.adapter.inbound.web.CheckinHandoffController
import com.diid.stayflow.guest.adapter.inbound.web.GuestController
import com.diid.stayflow.guest.adapter.inbound.web.PublicCheckinGroupController
import com.diid.stayflow.guest.adapter.inbound.web.response.GuestErrorResponse
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.GuestOperationFailureKind
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(assignableTypes = [GuestController::class, PublicCheckinGroupController::class, CheckinHandoffController::class])
class GuestExceptionHandler {
    @ExceptionHandler(GuestOperationException::class)
    fun operation(failure: GuestOperationException): ResponseEntity<GuestErrorResponse> {
        val status =
            when (failure.kind) {
                GuestOperationFailureKind.INVALID_INPUT -> 400
                GuestOperationFailureKind.UNAUTHENTICATED -> 401
                GuestOperationFailureKind.FORBIDDEN -> 403
                GuestOperationFailureKind.NOT_FOUND -> 404
                GuestOperationFailureKind.CONFLICT -> 409
                GuestOperationFailureKind.GONE -> 410
                GuestOperationFailureKind.TOO_MANY_REQUESTS -> 429
                GuestOperationFailureKind.UNAVAILABLE -> 503
            }
        // Subscription can fail before SSE starts; its Accept header must not turn a domain denial into HTTP 500.
        val response = ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON)
        failure.params["retryAfterSeconds"]?.let { response.header("Retry-After", it.toString()) }
        return response.body(GuestErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    /** Unique-index races that pass the application checks still answer with the specific code. */
    @ExceptionHandler(DataIntegrityViolationException::class)
    fun constraint(failure: DataIntegrityViolationException): ResponseEntity<GuestErrorResponse> {
        val detail = generateSequence<Throwable>(failure) { it.cause }.mapNotNull { it.message }.joinToString(" ")
        val body =
            when {
                "guests_phone_unique" in detail -> {
                    GuestErrorResponse("GUEST_DUPLICATE", "Another guest already uses this phone", mapOf("field" to "phone"))
                }

                "guests_email_unique" in detail -> {
                    GuestErrorResponse("GUEST_DUPLICATE", "Another guest already uses this email", mapOf("field" to "email"))
                }

                else -> {
                    GuestErrorResponse("GUEST_CONFLICT", "A guest resource constraint was violated")
                }
            }
        return ResponseEntity.status(409).body(body)
    }

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<GuestErrorResponse> =
        ResponseEntity
            .badRequest()
            .body(GuestErrorResponse("GUEST_INVALID_INPUT", "Request is invalid", invalidField(failure)))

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
