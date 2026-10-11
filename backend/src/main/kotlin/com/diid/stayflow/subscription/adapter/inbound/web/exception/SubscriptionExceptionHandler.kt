package com.diid.stayflow.subscription.adapter.inbound.web.exception

import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionFailureResponse
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailureKind
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.subscription.adapter.inbound.web"])
class SubscriptionExceptionHandler {
    @ExceptionHandler(SubscriptionFailure::class)
    fun failure(error: SubscriptionFailure): ResponseEntity<SubscriptionFailureResponse> {
        val status =
            when (error.kind) {
                SubscriptionFailureKind.INVALID_INPUT -> 400
                SubscriptionFailureKind.UNAUTHENTICATED -> 401
                SubscriptionFailureKind.FORBIDDEN -> 403
                SubscriptionFailureKind.NOT_FOUND -> 404
                SubscriptionFailureKind.CONFLICT -> 409
            }
        return ResponseEntity.status(status).body(SubscriptionFailureResponse(error.code, error.message, error.params.ifEmpty { null }))
    }

    @ExceptionHandler(DataIntegrityViolationException::class)
    fun conflict() =
        ResponseEntity
            .status(
                409,
            ).body(SubscriptionFailureResponse("SUBSCRIPTION_CONFLICT", "Subscription configuration changed concurrently"))

    @ExceptionHandler(HttpMessageNotReadableException::class, MethodArgumentTypeMismatchException::class)
    fun invalid() = ResponseEntity.badRequest().body(SubscriptionFailureResponse("SUBSCRIPTION_INVALID_INPUT", "Invalid request"))
}
