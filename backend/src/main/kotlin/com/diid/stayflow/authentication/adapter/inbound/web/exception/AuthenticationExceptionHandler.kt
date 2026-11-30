package com.diid.stayflow.authentication.adapter.inbound.web.exception

import com.diid.stayflow.authentication.adapter.inbound.web.AccountPasswordController
import com.diid.stayflow.authentication.adapter.inbound.web.AuthenticationController
import com.diid.stayflow.authentication.adapter.inbound.web.ConsoleAccountsController
import com.diid.stayflow.authentication.adapter.inbound.web.GuestDeviceSessionController
import com.diid.stayflow.authentication.adapter.inbound.web.OwnerAccountStatusController
import com.diid.stayflow.authentication.adapter.inbound.web.OwnerPasswordResetLinkController
import com.diid.stayflow.authentication.adapter.inbound.web.UserOnboardingController
import com.diid.stayflow.authentication.adapter.inbound.web.response.IdentityFailureResponse
import com.diid.stayflow.authentication.application.port.outbound.EmailDeliveryUnavailable
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.exception.OtpCooldownException
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(
    assignableTypes = [
        AuthenticationController::class,
        UserOnboardingController::class,
        ConsoleAccountsController::class,
        AccountPasswordController::class,
        GuestDeviceSessionController::class,
        OwnerPasswordResetLinkController::class,
        OwnerAccountStatusController::class,
    ],
)
class AuthenticationExceptionHandler {
    // Only credential-gated OTP requests expose retry timing; forgot-password keeps its uniform response.
    @ExceptionHandler(OtpCooldownException::class)
    fun cooldown(failure: OtpCooldownException): ResponseEntity<IdentityFailureResponse> =
        ResponseEntity
            .status(HttpStatus.TOO_MANY_REQUESTS)
            .header("Retry-After", failure.retryAfterSeconds.toString())
            .body(
                IdentityFailureResponse(
                    failure.code,
                    "A new code cannot be requested yet",
                    mapOf("retryAfterSeconds" to failure.retryAfterSeconds),
                ),
            )

    @ExceptionHandler(IdentityAuthenticationException::class)
    fun authentication(failure: IdentityAuthenticationException): ResponseEntity<IdentityFailureResponse> =
        ResponseEntity
            .status(
                when {
                    failure.code == "AUTHENTICATION_FORBIDDEN" -> 403
                    failure.code == "AUTHENTICATION_ACCOUNT_NOT_FOUND" -> 404
                    failure.code == "WORK_SHIFT_CONFLICT" -> 409
                    failure.code == "AUTHENTICATION_UNAVAILABLE" -> 503
                    failure.code == "INVALID_LOGIN_TICKET" -> 401
                    failure.code.startsWith("INVALID_") -> 400
                    else -> 401
                },
            ).body(
                IdentityFailureResponse(
                    failure.code,
                    MESSAGES[failure.code] ?: "Authentication failed",
                    if (failure.code == "INVALID_PASSWORD") mapOf("min" to 6, "max" to 128) else null,
                ),
            )

    @ExceptionHandler(MethodArgumentNotValidException::class, HttpMessageNotReadableException::class)
    fun invalid(failure: Exception) =
        ResponseEntity.badRequest().body(IdentityFailureResponse("INVALID_INPUT", "Request is invalid", invalidField(failure)))

    @ExceptionHandler(EmailDeliveryUnavailable::class)
    fun unavailable() =
        ResponseEntity
            .status(503)
            .body(IdentityFailureResponse("AUTHENTICATION_UNAVAILABLE", "Authentication is temporarily unavailable"))

    /** Names the rejected request field when Spring or Jackson reports one. */
    private fun invalidField(failure: Exception): Map<String, Any>? =
        when (failure) {
            is MethodArgumentNotValidException -> failure.bindingResult.fieldError?.field
            is HttpMessageNotReadableException -> (failure.cause as? JsonMappingException)?.fieldPath()
            else -> null
        }?.takeIf { it.isNotBlank() }?.let { mapOf("field" to it) }

    private fun JsonMappingException.fieldPath() = path.mapNotNull { it.fieldName }.joinToString(".")

    private companion object {
        // Uniform texts: authentication failures must not reveal which credential or account state failed.
        val MESSAGES =
            mapOf(
                "PASSWORD_RESET_LINK_INVALID" to "Password reset link is invalid or expired",
                "AUTHENTICATION_FAILED" to "Authentication failed",
                IdentityAuthenticationException.STAY_ENDED to "The stay has ended",
                "AUTHENTICATION_UNAVAILABLE" to "Authentication is temporarily unavailable",
                "INVALID_INPUT" to "Request is invalid",
                "INVALID_ONBOARDING" to "Guide platform or outcome is invalid",
                "INVALID_LOGIN_TICKET" to "Login ticket is invalid or expired",
                "INVALID_PASSWORD" to "Password must contain 6 to 128 characters, including a letter and a digit",
                "INVALID_WORK_SHIFT_INPUT" to "Work shift input is invalid",
                "WORK_SHIFT_CONFLICT" to "Work shift state conflicts with this request",
                "WORK_SHIFT_ENDED" to "Work shift has ended",
                "WORK_SHIFT_REQUIRED" to "An active work shift is required",
            )
    }
}
