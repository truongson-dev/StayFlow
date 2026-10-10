package com.diid.stayflow.agency.adapter.inbound.web.exception

import com.diid.stayflow.agency.adapter.inbound.web.response.AgencyFailureResponse
import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.exception.AgencyFailureKind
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
@RestControllerAdvice(basePackages = ["com.diid.stayflow.agency.adapter.inbound.web"])
class AgencyExceptionHandler {
    @ExceptionHandler(AgencyFailure::class)
    fun failure(error: AgencyFailure): ResponseEntity<AgencyFailureResponse> {
        val status =
            when (error.kind) {
                AgencyFailureKind.INVALID_INPUT -> 400
                AgencyFailureKind.UNAUTHENTICATED -> 401
                AgencyFailureKind.FORBIDDEN -> 403
                AgencyFailureKind.NOT_FOUND -> 404
                AgencyFailureKind.CONFLICT -> 409
            }
        return ResponseEntity.status(status).body(AgencyFailureResponse(error.code, error.message, error.params.ifEmpty { null }))
    }

    @ExceptionHandler(DataIntegrityViolationException::class, org.hibernate.exception.ConstraintViolationException::class)
    fun constraint() = ResponseEntity.status(409).body(AgencyFailureResponse("AGENCY_CONFLICT", "Resource constraint was violated"))

    @ExceptionHandler(
        MethodArgumentNotValidException::class,
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        IllegalArgumentException::class,
    )
    fun invalid(failure: Exception) =
        ResponseEntity.badRequest().body(AgencyFailureResponse("AGENCY_INVALID_INPUT", "Invalid input", invalidField(failure)))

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
