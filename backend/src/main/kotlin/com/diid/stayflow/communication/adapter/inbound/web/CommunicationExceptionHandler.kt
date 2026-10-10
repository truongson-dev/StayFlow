package com.diid.stayflow.communication.adapter.inbound.web

import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.service.MessageMediaPolicy
import com.fasterxml.jackson.databind.JsonMappingException
import org.apache.tomcat.util.http.fileupload.impl.SizeException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException
import org.springframework.web.multipart.MaxUploadSizeExceededException
import org.springframework.web.multipart.MultipartException

/**
 * Keeps RFC 9457 ProblemDetail (`detail`) for existing clients and adds the shared envelope fields:
 * stable `code`, optional flat `params` and English developer `message`.
 */
@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.communication.adapter.inbound.web"])
class CommunicationExceptionHandler {
    @ExceptionHandler(CommunicationOperationException::class)
    fun handle(failure: CommunicationOperationException): ResponseEntity<ProblemDetail> =
        response(failure.kind.name, failure.code, failure.message, failure.params)

    @ExceptionHandler(CommunicationFailure::class)
    fun identityFailure(failure: CommunicationFailure): ResponseEntity<ProblemDetail> =
        response(failure.kind.name, failure.code, failure.message, failure.params)

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentNotValidException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<ProblemDetail> =
        response("INVALID_INPUT", "COMMUNICATION_INVALID_INPUT", "Request is invalid", invalidField(failure).orEmpty())

    /**
     * A multipart body that could not be parsed. One over the server's multipart limit is still an attachment over this
     * context's own limit: Spring reports it as [MaxUploadSizeExceededException] while it resolves a file part, but as a
     * plain [MultipartException] around Tomcat's size failure while it reads the JSON `message` part.
     */
    @ExceptionHandler(MultipartException::class)
    fun multipart(failure: MultipartException): ResponseEntity<ProblemDetail> =
        if (failure.exceedsUploadLimit()) {
            response(
                "PAYLOAD_TOO_LARGE",
                "COMMUNICATION_MEDIA_TOO_LARGE",
                "Attachment must be at most 25 MiB",
                mapOf("maxBytes" to MessageMediaPolicy.MAX_ATTACHMENT_BYTES),
            )
        } else {
            response("INVALID_INPUT", "COMMUNICATION_INVALID_INPUT", "Request is invalid", emptyMap())
        }

    private fun response(
        kind: String,
        code: String,
        detail: String?,
        params: Map<String, Any>,
    ): ResponseEntity<ProblemDetail> {
        val status =
            when (kind) {
                "INVALID_INPUT" -> HttpStatus.BAD_REQUEST
                "UNAUTHENTICATED" -> HttpStatus.UNAUTHORIZED
                "FORBIDDEN" -> HttpStatus.FORBIDDEN
                "NOT_FOUND" -> HttpStatus.NOT_FOUND
                "CONFLICT" -> HttpStatus.CONFLICT
                "PAYLOAD_TOO_LARGE" -> HttpStatus.CONTENT_TOO_LARGE
                else -> HttpStatus.SERVICE_UNAVAILABLE
            }
        val message = detail ?: code
        val problem =
            ProblemDetail.forStatusAndDetail(status, message).also {
                it.setProperty("code", code)
                it.setProperty("message", message)
                if (params.isNotEmpty()) it.setProperty("params", params)
            }
        return ResponseEntity.status(status).body(problem)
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

    private fun MultipartException.exceedsUploadLimit() =
        generateSequence<Throwable>(this) { it.cause }.any { it is MaxUploadSizeExceededException || it is SizeException }
}
