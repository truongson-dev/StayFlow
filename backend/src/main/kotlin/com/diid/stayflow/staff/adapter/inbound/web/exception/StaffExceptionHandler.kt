package com.diid.stayflow.staff.adapter.inbound.web.exception

import com.diid.stayflow.staff.adapter.inbound.web.response.StaffFailureResponse
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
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
@RestControllerAdvice(basePackages = ["com.diid.stayflow.staff.adapter.inbound.web"])
class StaffExceptionHandler {
    @ExceptionHandler(StaffFailure::class)
    fun staff(failure: StaffFailure): ResponseEntity<StaffFailureResponse> {
        val status =
            when (failure.kind) {
                StaffFailureKind.INVALID_INPUT -> 400
                StaffFailureKind.UNAUTHENTICATED, StaffFailureKind.VERIFICATION_FAILED -> 401
                StaffFailureKind.FORBIDDEN -> 403
                StaffFailureKind.NOT_FOUND -> 404
                StaffFailureKind.CONFLICT -> 409
                StaffFailureKind.COOLDOWN -> 429
                StaffFailureKind.UNAVAILABLE -> 503
            }
        val response = ResponseEntity.status(status)
        failure.retryAfterSeconds?.let { response.header("Retry-After", it.toString()) }
        val params = failure.params + listOfNotNull(failure.retryAfterSeconds?.let { "retryAfterSeconds" to it })
        return response.body(StaffFailureResponse(failure.code, failure.message, params.ifEmpty { null }))
    }

    @ExceptionHandler(DataIntegrityViolationException::class, jakarta.persistence.EntityExistsException::class)
    fun constraint() =
        ResponseEntity.status(409).body(StaffFailureResponse("STAFF_CONFLICT", "Staff data conflicts with an existing resource"))

    @ExceptionHandler(
        MethodArgumentNotValidException::class,
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        IllegalArgumentException::class,
    )
    fun invalid(failure: Exception) =
        ResponseEntity.badRequest().body(StaffFailureResponse("STAFF_INVALID_INPUT", "Invalid staff input", invalidField(failure)))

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
