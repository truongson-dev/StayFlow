package com.diid.stayflow.property.adapter.inbound.web.exception

import com.diid.stayflow.property.adapter.inbound.web.response.PropertyFailureResponse
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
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
@RestControllerAdvice(basePackages = ["com.diid.stayflow.property.adapter.inbound.web"])
class PropertyExceptionHandler {
    @ExceptionHandler(PropertyFailure::class)
    fun property(failure: PropertyFailure): ResponseEntity<PropertyFailureResponse> {
        val status =
            when (failure.kind) {
                PropertyFailureKind.INVALID_INPUT -> 400
                PropertyFailureKind.UNAUTHENTICATED, PropertyFailureKind.VERIFICATION_FAILED -> 401
                PropertyFailureKind.FORBIDDEN -> 403
                PropertyFailureKind.NOT_FOUND -> 404
                PropertyFailureKind.CONFLICT -> 409
                PropertyFailureKind.COOLDOWN -> 429
                PropertyFailureKind.UNAVAILABLE -> 503
            }
        val response = ResponseEntity.status(status)
        failure.retryAfterSeconds?.let { response.header("Retry-After", it.toString()) }
        val params = failure.params + listOfNotNull(failure.retryAfterSeconds?.let { "retryAfterSeconds" to it })
        return response.body(PropertyFailureResponse(failure.code, failure.message ?: failure.code, params.ifEmpty { null }))
    }

    @ExceptionHandler(DataIntegrityViolationException::class, org.hibernate.exception.ConstraintViolationException::class)
    fun constraint() =
        ResponseEntity
            .status(409)
            .body(PropertyFailureResponse("PROPERTY_CONFLICT", "Code already exists or a resource constraint was violated"))

    @ExceptionHandler(
        MethodArgumentNotValidException::class,
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        IllegalArgumentException::class,
    )
    fun invalid(failure: Exception) =
        ResponseEntity.badRequest().body(PropertyFailureResponse("PROPERTY_INVALID_INPUT", "Invalid property input", invalidField(failure)))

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
