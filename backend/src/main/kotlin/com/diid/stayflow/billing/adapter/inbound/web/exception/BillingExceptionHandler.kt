package com.diid.stayflow.billing.adapter.inbound.web.exception

import com.diid.stayflow.billing.adapter.inbound.web.response.BillingErrorResponse
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind
import com.diid.stayflow.billing.domain.exception.BillingFailure
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MissingRequestHeaderException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.billing.adapter.inbound.web"])
class BillingExceptionHandler {
    @ExceptionHandler(BillingOperationException::class)
    fun operation(failure: BillingOperationException): ResponseEntity<BillingErrorResponse> {
        val status =
            when (failure.kind) {
                BillingOperationFailureKind.INVALID_INPUT -> 400
                BillingOperationFailureKind.UNAUTHENTICATED -> 401
                BillingOperationFailureKind.FORBIDDEN -> 403
                BillingOperationFailureKind.NOT_FOUND -> 404
                BillingOperationFailureKind.CONFLICT -> 409
                BillingOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity
            .status(status)
            .body(BillingErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    /** Raised by the strict request deserializers before any use case runs. */
    @ExceptionHandler(BillingFailure::class)
    fun request(failure: BillingFailure) =
        operation(
            BillingOperationException(
                failure.code,
                BillingOperationFailureKind.valueOf(failure.kind.name),
                failure.message ?: failure.code,
                failure.params,
            ),
        )

    /** Last line behind the domain checks, e.g. a concurrent writer hitting a unique index. */
    @ExceptionHandler(DataIntegrityViolationException::class, org.hibernate.exception.ConstraintViolationException::class)
    fun constraint() =
        ResponseEntity.status(409).body(BillingErrorResponse("BILLING_CONFLICT", "A billing record changed concurrently; retry"))

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        MissingRequestHeaderException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<BillingErrorResponse> {
        // Jackson wraps the failure a strict deserializer raised for its own field.
        val causes = generateSequence(failure.cause) { it.cause }
        causes.filterIsInstance<BillingFailure>().firstOrNull()?.let { return request(it) }
        causes.filterIsInstance<BillingOperationException>().firstOrNull()?.let { return operation(it) }
        return ResponseEntity.badRequest().body(BillingErrorResponse("BILLING_INVALID_INPUT", "Request is invalid", invalidField(failure)))
    }

    /** Names the rejected request field when Spring or Jackson reports one. */
    private fun invalidField(failure: Exception): Map<String, Any>? =
        when (failure) {
            is MethodArgumentTypeMismatchException -> failure.name
            is MissingServletRequestParameterException -> failure.parameterName
            is MissingRequestHeaderException -> failure.headerName
            is HttpMessageNotReadableException -> (failure.cause as? JsonMappingException)?.fieldPath()
            else -> null
        }?.takeIf { it.isNotBlank() }?.let { mapOf("field" to it) }

    private fun JsonMappingException.fieldPath() = path.mapNotNull { it.fieldName }.joinToString(".")
}
