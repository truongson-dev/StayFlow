package com.diid.stayflow.einvoice.adapter.inbound.web.exception

import com.diid.stayflow.einvoice.adapter.inbound.web.response.EinvoiceErrorResponse
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationFailureKind
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailure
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
@RestControllerAdvice(basePackages = ["com.diid.stayflow.einvoice.adapter.inbound.web"])
class EinvoiceExceptionHandler {
    @ExceptionHandler(EinvoiceOperationException::class)
    fun operation(failure: EinvoiceOperationException): ResponseEntity<EinvoiceErrorResponse> {
        val status =
            when (failure.kind) {
                EinvoiceOperationFailureKind.INVALID_INPUT -> 400
                EinvoiceOperationFailureKind.UNAUTHENTICATED, EinvoiceOperationFailureKind.VERIFICATION_FAILED -> 401
                EinvoiceOperationFailureKind.FORBIDDEN -> 403
                EinvoiceOperationFailureKind.NOT_FOUND -> 404
                EinvoiceOperationFailureKind.CONFLICT -> 409
                EinvoiceOperationFailureKind.COOLDOWN -> 429
                EinvoiceOperationFailureKind.PROVIDER_ERROR -> 502
                EinvoiceOperationFailureKind.UNAVAILABLE -> 503
            }
        val response = ResponseEntity.status(status)
        failure.retryAfterSeconds?.let { response.header("Retry-After", it.toString()) }
        val params = failure.params + listOfNotNull(failure.retryAfterSeconds?.let { "retryAfterSeconds" to it })
        return response.body(EinvoiceErrorResponse(failure.code, failure.message ?: failure.code, params.ifEmpty { null }))
    }

    /** Raised by the strict request deserializers and controllers before any use case runs. */
    @ExceptionHandler(EinvoiceFailure::class)
    fun request(failure: EinvoiceFailure) =
        operation(
            EinvoiceOperationException(
                failure.code,
                EinvoiceOperationFailureKind.valueOf(failure.kind.name),
                failure.message ?: failure.code,
                failure.params,
                failure.retryAfterSeconds,
            ),
        )

    /** Last line behind the domain checks, e.g. two drafts racing for the booking's active-invoice index. */
    @ExceptionHandler(DataIntegrityViolationException::class)
    fun constraint() =
        ResponseEntity.status(409).body(EinvoiceErrorResponse("EINVOICE_CONFLICT", "An e-invoice record changed concurrently; retry"))

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<EinvoiceErrorResponse> {
        // Jackson wraps the failure a strict deserializer raised for its own field.
        val causes = generateSequence(failure.cause) { it.cause }
        causes.filterIsInstance<EinvoiceFailure>().firstOrNull()?.let { return request(it) }
        return ResponseEntity.badRequest().body(
            EinvoiceErrorResponse("EINVOICE_INVALID_INPUT", "Request is invalid", invalidField(failure)),
        )
    }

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
