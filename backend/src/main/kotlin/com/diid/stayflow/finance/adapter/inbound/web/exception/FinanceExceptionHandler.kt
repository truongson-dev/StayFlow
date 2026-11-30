package com.diid.stayflow.finance.adapter.inbound.web.exception

import com.diid.stayflow.finance.adapter.inbound.web.response.FinanceErrorResponse
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationFailureKind
import com.diid.stayflow.finance.domain.exception.FinanceFailure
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
@RestControllerAdvice(basePackages = ["com.diid.stayflow.finance.adapter.inbound.web"])
class FinanceExceptionHandler {
    @ExceptionHandler(FinanceOperationException::class)
    fun operation(failure: FinanceOperationException): ResponseEntity<FinanceErrorResponse> {
        val status =
            when (failure.kind) {
                FinanceOperationFailureKind.INVALID_INPUT -> 400
                FinanceOperationFailureKind.UNAUTHENTICATED -> 401
                FinanceOperationFailureKind.FORBIDDEN -> 403
                FinanceOperationFailureKind.NOT_FOUND -> 404
                FinanceOperationFailureKind.CONFLICT -> 409
                FinanceOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity
            .status(status)
            .body(FinanceErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    /** Raised by the strict request deserializers before any use case runs. */
    @ExceptionHandler(FinanceFailure::class)
    fun request(failure: FinanceFailure) =
        operation(
            FinanceOperationException(
                failure.code,
                FinanceOperationFailureKind.valueOf(failure.kind.name),
                failure.message ?: failure.code,
                failure.params,
            ),
        )

    /** Last line behind the domain checks, e.g. a concurrent writer hitting a unique index. */
    @ExceptionHandler(DataIntegrityViolationException::class, org.hibernate.exception.ConstraintViolationException::class)
    fun constraint() =
        ResponseEntity.status(409).body(FinanceErrorResponse("FINANCE_CONFLICT", "A finance record changed concurrently; retry"))

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        MissingRequestHeaderException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<FinanceErrorResponse> {
        // Jackson wraps the failure a strict deserializer raised for its own field.
        val causes = generateSequence(failure.cause) { it.cause }
        causes.filterIsInstance<FinanceFailure>().firstOrNull()?.let { return request(it) }
        causes.filterIsInstance<FinanceOperationException>().firstOrNull()?.let { return operation(it) }
        return ResponseEntity.badRequest().body(FinanceErrorResponse("FINANCE_INVALID_INPUT", "Request is invalid", invalidField(failure)))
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
