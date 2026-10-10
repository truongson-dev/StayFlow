package com.diid.stayflow.shared.bootstrap.config

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.servlet.http.HttpServletRequest
import org.apache.tomcat.util.http.fileupload.impl.SizeException
import org.slf4j.LoggerFactory
import org.springframework.beans.TypeMismatchException
import org.springframework.core.Ordered
import org.springframework.core.annotation.AnnotatedElementUtils
import org.springframework.core.annotation.Order
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.security.access.AccessDeniedException
import org.springframework.security.core.AuthenticationException
import org.springframework.validation.BindException
import org.springframework.web.ErrorResponse
import org.springframework.web.HttpMediaTypeNotAcceptableException
import org.springframework.web.HttpMediaTypeNotSupportedException
import org.springframework.web.HttpRequestMethodNotSupportedException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.multipart.MaxUploadSizeExceededException
import org.springframework.web.multipart.MultipartException
import org.springframework.web.servlet.NoHandlerFoundException
import org.springframework.web.servlet.resource.NoResourceFoundException
import org.springframework.web.util.DisconnectedClientHelper

/**
 * Answers failures no context handler owns with the shared envelope `{code, message}` and the real HTTP status:
 * an unknown route, a wrong method, an unsupported or unacceptable media type, an upload over the multipart size
 * limits, and any uncaught exception.
 * It is the only unscoped advice and runs last: every context handler is scoped to its own controllers and declares
 * `@Order(Ordered.LOWEST_PRECEDENCE - 1)`, so its codes always win. Other Spring, Spring Security and
 * `@ResponseStatus` failures keep Spring's default handling and status.
 */
@RestControllerAdvice
@Order(Ordered.LOWEST_PRECEDENCE)
class ApiFallbackExceptionHandler {
    private val logger = LoggerFactory.getLogger(javaClass)

    @ExceptionHandler(NoResourceFoundException::class, NoHandlerFoundException::class)
    fun notFound(failure: Exception) = respond(404, "NOT_FOUND", "No API route matches the request", failure)

    @ExceptionHandler(HttpRequestMethodNotSupportedException::class)
    fun methodNotAllowed(failure: HttpRequestMethodNotSupportedException) =
        respond(405, "METHOD_NOT_ALLOWED", "The route does not accept this HTTP method", failure)

    @ExceptionHandler(HttpMediaTypeNotAcceptableException::class)
    fun notAcceptable(failure: HttpMediaTypeNotAcceptableException) =
        respond(406, "NOT_ACCEPTABLE", "The route cannot produce an accepted media type", failure)

    @ExceptionHandler(HttpMediaTypeNotSupportedException::class)
    fun unsupportedMediaType(failure: HttpMediaTypeNotSupportedException) =
        respond(415, "UNSUPPORTED_MEDIA_TYPE", "The route does not accept this content type", failure)

    /**
     * A multipart body over `spring.servlet.multipart.max-file-size` or `max-request-size`. Multipart parsing is lazy,
     * so it fails while the controller's arguments resolve and a context that owns an upload code answers first.
     * Spring reports the size failure as [MaxUploadSizeExceededException] while it resolves a file part, but as a plain
     * [MultipartException] around Tomcat's size failure while it reads a non-file part; any other multipart failure
     * stays an uncaught one.
     */
    @ExceptionHandler(MultipartException::class)
    fun multipart(
        failure: MultipartException,
        request: HttpServletRequest,
    ): ResponseEntity<ApiFailureResponse> {
        if (generateSequence<Throwable>(failure) { it.cause }.none { it is MaxUploadSizeExceededException || it is SizeException }) {
            return unexpected(failure, request)
        }
        return respond(
            413,
            "PAYLOAD_TOO_LARGE",
            "The upload exceeds the size limit",
            null,
            uploadLimit(failure)?.let { mapOf("maxBytes" to it) },
        )
    }

    /** The message of an uncaught exception may hold internal or personal data; only the server log keeps it. */
    @ExceptionHandler(Exception::class)
    fun unexpected(
        failure: Exception,
        request: HttpServletRequest,
    ): ResponseEntity<ApiFailureResponse> {
        if (keepsDefaultHandling(failure)) throw failure
        logger.error("Unhandled API failure on {} {}", request.method, request.requestURI, failure)
        return respond(500, "INTERNAL_ERROR", "The server could not complete the request", null)
    }

    private fun respond(
        status: Int,
        code: String,
        message: String,
        source: Exception?,
        params: Map<String, Any>? = null,
    ): ResponseEntity<ApiFailureResponse> {
        val headers = HttpHeaders()
        // Allow (405) and Accept (415) tell the client what the route supports.
        (source as? ErrorResponse)?.let { headers.addAll(it.headers) }
        // A preset type answers even a request whose Accept header excludes JSON (406).
        headers.contentType = MediaType.APPLICATION_JSON
        return ResponseEntity.status(status).headers(headers).body(ApiFailureResponse(code, message, params))
    }

    /**
     * The byte limit the upload exceeded. Spring's servlet resolver reports -1, so the limit comes from the container's
     * size failure: the per-file limit for one oversized part, the request limit for the whole body.
     */
    private fun uploadLimit(failure: MultipartException): Long? =
        (failure as? MaxUploadSizeExceededException)?.maxUploadSize?.takeIf { it > 0 }
            ?: generateSequence<Throwable>(failure) { it.cause }
                .filterIsInstance<SizeException>()
                .firstOrNull()
                ?.permittedSize
                ?.takeIf { it > 0 }

    /**
     * Rethrowing the original exception lets Spring answer as it would without this advice: other framework failures
     * and malformed requests with their own 4xx status, security failures through the filter chain, `@ResponseStatus`
     * exceptions with their status, and nothing for a client that already disconnected.
     */
    private fun keepsDefaultHandling(failure: Exception) =
        failure is ErrorResponse ||
            failure is HttpMessageNotReadableException ||
            failure is TypeMismatchException ||
            failure is BindException ||
            failure is AccessDeniedException ||
            failure is AuthenticationException ||
            DisconnectedClientHelper.isClientDisconnectedException(failure) ||
            AnnotatedElementUtils.hasAnnotation(failure.javaClass, ResponseStatus::class.java)
}

/** The shared error envelope; of the fallback codes only `PAYLOAD_TOO_LARGE` carries params (`maxBytes`). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ApiFailureResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)
