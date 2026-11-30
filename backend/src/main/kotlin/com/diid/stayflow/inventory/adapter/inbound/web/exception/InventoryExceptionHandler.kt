package com.diid.stayflow.inventory.adapter.inbound.web.exception

import com.diid.stayflow.inventory.adapter.inbound.web.response.InventoryErrorResponse
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationFailureKind
import com.diid.stayflow.inventory.domain.exception.InventoryFailure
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
@RestControllerAdvice(basePackages = ["com.diid.stayflow.inventory.adapter.inbound.web"])
class InventoryExceptionHandler {
    @ExceptionHandler(InventoryOperationException::class)
    fun operation(failure: InventoryOperationException): ResponseEntity<InventoryErrorResponse> {
        val status =
            when (failure.kind) {
                InventoryOperationFailureKind.INVALID_INPUT -> 400
                InventoryOperationFailureKind.UNAUTHENTICATED -> 401
                InventoryOperationFailureKind.FORBIDDEN -> 403
                InventoryOperationFailureKind.NOT_FOUND -> 404
                InventoryOperationFailureKind.CONFLICT -> 409
                InventoryOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity
            .status(status)
            .body(InventoryErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    /** Raised by the strict request deserializers before any use case runs. */
    @ExceptionHandler(InventoryFailure::class)
    fun request(failure: InventoryFailure) =
        operation(
            InventoryOperationException(
                failure.code,
                InventoryOperationFailureKind.valueOf(failure.kind.name),
                failure.message ?: failure.code,
                failure.params,
            ),
        )

    /** Last line behind the domain checks, e.g. a concurrent writer hitting a unique index. */
    @ExceptionHandler(DataIntegrityViolationException::class, org.hibernate.exception.ConstraintViolationException::class)
    fun constraint() =
        ResponseEntity.status(409).body(InventoryErrorResponse("INVENTORY_CONFLICT", "An inventory record changed concurrently; retry"))

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        MissingRequestHeaderException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<InventoryErrorResponse> {
        // Jackson wraps the failure a strict deserializer raised for its own field.
        val causes = generateSequence(failure.cause) { it.cause }
        causes.filterIsInstance<InventoryFailure>().firstOrNull()?.let { return request(it) }
        causes.filterIsInstance<InventoryOperationException>().firstOrNull()?.let { return operation(it) }
        return ResponseEntity.badRequest().body(
            InventoryErrorResponse("INVENTORY_INVALID_INPUT", "Request is invalid", invalidField(failure)),
        )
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
