package com.diid.stayflow.configuration.adapter.inbound.web.exception

import com.diid.stayflow.configuration.adapter.inbound.web.response.ConfigurationFailureResponse
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind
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
@RestControllerAdvice(basePackages = ["com.diid.stayflow.configuration.adapter.inbound.web"])
class ConfigurationExceptionHandler {
    @ExceptionHandler(ConfigurationFailure::class)
    fun configuration(failure: ConfigurationFailure): ResponseEntity<ConfigurationFailureResponse> {
        val status =
            when (failure.kind) {
                ConfigurationFailureKind.INVALID_INPUT -> 400
                ConfigurationFailureKind.UNAUTHENTICATED, ConfigurationFailureKind.VERIFICATION_FAILED -> 401
                ConfigurationFailureKind.FORBIDDEN -> 403
                ConfigurationFailureKind.NOT_FOUND -> 404
                ConfigurationFailureKind.CONFLICT -> 409
                ConfigurationFailureKind.COOLDOWN -> 429
                ConfigurationFailureKind.UNAVAILABLE -> 503
            }
        val response = ResponseEntity.status(status)
        failure.retryAfterSeconds?.let { response.header("Retry-After", it.toString()) }
        val params = failure.params + listOfNotNull(failure.retryAfterSeconds?.let { "retryAfterSeconds" to it })
        return response.body(ConfigurationFailureResponse(failure.code, failure.message ?: failure.code, params.ifEmpty { null }))
    }

    @ExceptionHandler(DataIntegrityViolationException::class)
    fun constraint() =
        ResponseEntity
            .status(409)
            .body(
                ConfigurationFailureResponse(
                    "CONFIGURATION_CONFLICT",
                    "Configuration key already exists or a resource constraint was violated",
                ),
            )

    @ExceptionHandler(
        MethodArgumentNotValidException::class,
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        IllegalArgumentException::class,
    )
    fun invalid(failure: Exception): ResponseEntity<ConfigurationFailureResponse> {
        // A strict request deserializer reports its own field; Jackson may wrap that failure.
        val wrapped = generateSequence(failure.cause) { it.cause }.filterIsInstance<ConfigurationFailure>().firstOrNull()
        if (wrapped != null) return configuration(wrapped)
        return ResponseEntity
            .badRequest()
            .body(ConfigurationFailureResponse("CONFIGURATION_INVALID_INPUT", "Invalid configuration input", invalidField(failure)))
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
