package com.diid.stayflow.authorization.adapter.inbound.web.exception

import com.diid.stayflow.authorization.adapter.inbound.web.AuthorizationController
import com.diid.stayflow.authorization.adapter.inbound.web.response.AuthorizationFailureResponse
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationFailure
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationFailureKind
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(
    assignableTypes = [
        AuthorizationController::class,
        com.diid.stayflow.authorization.adapter.inbound.web.AdminAuthorizationController::class,
    ],
)
class AuthorizationExceptionHandler {
    @ExceptionHandler(AuthorizationFailure::class)
    fun failure(failure: AuthorizationFailure): ResponseEntity<AuthorizationFailureResponse> =
        ResponseEntity
            .status(
                when (failure.kind) {
                    AuthorizationFailureKind.UNAUTHENTICATED, AuthorizationFailureKind.VERIFICATION_FAILED -> 401
                    AuthorizationFailureKind.FORBIDDEN -> 403
                    AuthorizationFailureKind.NOT_FOUND -> 404
                    AuthorizationFailureKind.INVALID_INPUT -> 400
                    AuthorizationFailureKind.CONFLICT -> 409
                    AuthorizationFailureKind.UNAVAILABLE -> 503
                },
            ).body(AuthorizationFailureResponse(failure.code, params = failure.params.ifEmpty { null }))

    @ExceptionHandler(ActionVerificationFailure::class)
    fun verification(failure: ActionVerificationFailure): ResponseEntity<AuthorizationFailureResponse> {
        val builder =
            ResponseEntity.status(
                when (failure.kind) {
                    ActionVerificationFailureKind.COOLDOWN -> 429
                    ActionVerificationFailureKind.UNAVAILABLE -> 503
                    ActionVerificationFailureKind.INVALID_INPUT -> 400
                    ActionVerificationFailureKind.UNAUTHENTICATED -> 401
                },
            )
        if (failure.retryAfterSeconds != null) builder.header("Retry-After", failure.retryAfterSeconds.toString())
        return builder.body(
            AuthorizationFailureResponse(
                failure.code,
                params = failure.retryAfterSeconds?.let { mapOf("retryAfterSeconds" to it) },
            ),
        )
    }

    @ExceptionHandler(
        MethodArgumentNotValidException::class,
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
    )
    fun invalid(failure: Exception) =
        ResponseEntity.badRequest().body(AuthorizationFailureResponse("INVALID_INPUT", "Request is invalid", invalidField(failure)))

    @ExceptionHandler(DataIntegrityViolationException::class)
    fun conflict() = ResponseEntity.status(409).body(AuthorizationFailureResponse("AUTHORIZATION_CONFLICT"))

    /** Names the rejected request field when Spring or Jackson reports one. */
    private fun invalidField(failure: Exception): Map<String, Any>? =
        when (failure) {
            is MethodArgumentNotValidException -> failure.bindingResult.fieldError?.field
            is MethodArgumentTypeMismatchException -> failure.name
            is HttpMessageNotReadableException -> (failure.cause as? JsonMappingException)?.fieldPath()
            else -> null
        }?.takeIf { it.isNotBlank() }?.let { mapOf("field" to it) }

    private fun JsonMappingException.fieldPath() = path.mapNotNull { it.fieldName }.joinToString(".")
}
