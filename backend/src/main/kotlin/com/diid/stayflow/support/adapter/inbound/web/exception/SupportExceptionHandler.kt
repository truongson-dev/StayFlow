package com.diid.stayflow.support.adapter.inbound.web.exception

import com.diid.stayflow.support.adapter.inbound.web.response.SupportFailureResponse
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind
import com.diid.stayflow.support.domain.service.SupportMediaPolicy
import com.fasterxml.jackson.databind.JsonMappingException
import org.apache.tomcat.util.http.fileupload.impl.SizeException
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
import org.springframework.web.multipart.MaxUploadSizeExceededException
import org.springframework.web.multipart.MultipartException
import org.springframework.web.multipart.support.MissingServletRequestPartException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.support.adapter.inbound.web"])
class SupportExceptionHandler {
    @ExceptionHandler(SupportFailure::class)
    fun failure(error: SupportFailure): ResponseEntity<SupportFailureResponse> {
        val status =
            when (error.kind) {
                SupportFailureKind.INVALID_INPUT -> 400
                SupportFailureKind.PAYLOAD_TOO_LARGE -> 413
                SupportFailureKind.UNAUTHENTICATED -> 401
                SupportFailureKind.FORBIDDEN -> 403
                SupportFailureKind.NOT_FOUND -> 404
                SupportFailureKind.CONFLICT -> 409
                SupportFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity.status(status).body(SupportFailureResponse(error.code, error.message, error.params.ifEmpty { null }))
    }

    @ExceptionHandler(DataIntegrityViolationException::class, org.hibernate.exception.ConstraintViolationException::class)
    fun constraint() = ResponseEntity.status(409).body(SupportFailureResponse("SUPPORT_CONFLICT", "Resource constraint was violated"))

    @ExceptionHandler(
        MethodArgumentNotValidException::class,
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        IllegalArgumentException::class,
        MissingServletRequestPartException::class,
    )
    fun invalid(failure: Exception) =
        ResponseEntity.badRequest().body(SupportFailureResponse("SUPPORT_INVALID_INPUT", "Invalid input", invalidField(failure)))

    /**
     * A multipart body that could not be parsed. One over the server's multipart limit is still an attachment over this
     * context's own limit, whether Spring reports it as [MaxUploadSizeExceededException] or as a plain
     * [MultipartException] around Tomcat's size failure.
     */
    @ExceptionHandler(MultipartException::class)
    fun multipart(failure: MultipartException) =
        if (failure.exceedsUploadLimit()) {
            ResponseEntity.status(413).body(
                SupportFailureResponse(
                    "SUPPORT_MEDIA_TOO_LARGE",
                    "Each attachment must be at most 10 MB",
                    mapOf("maxBytes" to SupportMediaPolicy.MAX_BYTES),
                ),
            )
        } else {
            ResponseEntity.badRequest().body(SupportFailureResponse("SUPPORT_INVALID_INPUT", "Invalid input"))
        }

    /** Names the rejected request field when Spring or Jackson reports one. */
    private fun invalidField(failure: Exception): Map<String, Any>? =
        when (failure) {
            is MethodArgumentNotValidException -> failure.bindingResult.fieldError?.field
            is MethodArgumentTypeMismatchException -> failure.name
            is MissingServletRequestParameterException -> failure.parameterName
            is MissingServletRequestPartException -> failure.requestPartName
            is HttpMessageNotReadableException -> (failure.cause as? JsonMappingException)?.fieldPath()
            else -> null
        }?.takeIf { it.isNotBlank() }?.let { mapOf("field" to it) }

    private fun JsonMappingException.fieldPath() = path.mapNotNull { it.fieldName }.joinToString(".")

    private fun MultipartException.exceedsUploadLimit() =
        generateSequence<Throwable>(this) { it.cause }.any { it is MaxUploadSizeExceededException || it is SizeException }
}
