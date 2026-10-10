package com.diid.stayflow.pricing.adapter.inbound.web.exception

import com.diid.stayflow.pricing.adapter.inbound.web.response.PricingFailureResponse
import com.diid.stayflow.pricing.application.result.PricingOperationException
import com.diid.stayflow.pricing.application.result.PricingOperationFailureKind
import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.pricing.adapter.inbound.web"])
class PricingExceptionHandler {
    @ExceptionHandler(PricingOperationException::class)
    fun operation(failure: PricingOperationException) = respond(failure.kind, failure.code, failure.message, failure.params)

    /** Identity and request decoding fail before a use case runs. */
    @ExceptionHandler(PricingFailure::class)
    fun pricing(failure: PricingFailure) =
        respond(PricingOperationFailureKind.valueOf(failure.kind.name), failure.code, failure.message, failure.params)

    @ExceptionHandler(DataIntegrityViolationException::class)
    fun constraint() =
        ResponseEntity.status(409).body(PricingFailureResponse("PRICING_CONFLICT", "A pricing resource constraint was violated"))

    @ExceptionHandler(
        MethodArgumentNotValidException::class,
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        IllegalArgumentException::class,
    )
    fun invalid(failure: Exception): ResponseEntity<PricingFailureResponse> {
        // A strict request deserializer reports its own field; Jackson may wrap that failure.
        val wrapped = generateSequence(failure.cause) { it.cause }.filterIsInstance<PricingFailure>().firstOrNull()
        if (wrapped != null) return pricing(wrapped)
        return ResponseEntity
            .badRequest()
            .body(PricingFailureResponse("PRICING_INVALID_INPUT", "Invalid pricing input", invalidField(failure)))
    }

    private fun respond(
        kind: PricingOperationFailureKind,
        code: String,
        message: String?,
        params: Map<String, Any>,
    ): ResponseEntity<PricingFailureResponse> {
        val status =
            when (kind) {
                PricingOperationFailureKind.INVALID_INPUT -> 400
                PricingOperationFailureKind.UNAUTHENTICATED -> 401
                PricingOperationFailureKind.FORBIDDEN -> 403
                PricingOperationFailureKind.NOT_FOUND -> 404
                PricingOperationFailureKind.CONFLICT -> 409
                PricingOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity.status(status).body(PricingFailureResponse(code, message ?: code, params.ifEmpty { null }))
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
