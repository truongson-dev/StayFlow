package com.diid.stayflow.task.adapter.inbound.web.exception

import com.diid.stayflow.task.adapter.inbound.web.TaskController
import com.diid.stayflow.task.adapter.inbound.web.response.TaskErrorResponse
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import com.fasterxml.jackson.databind.JsonMappingException
import org.apache.tomcat.util.http.fileupload.impl.SizeException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException
import org.springframework.web.multipart.MaxUploadSizeExceededException
import org.springframework.web.multipart.MultipartException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(assignableTypes = [TaskController::class])
class TaskExceptionHandler {
    @ExceptionHandler(TaskOperationException::class)
    fun operation(failure: TaskOperationException): ResponseEntity<TaskErrorResponse> {
        val status =
            when (failure.kind) {
                TaskOperationFailureKind.INVALID_INPUT -> 400
                TaskOperationFailureKind.PAYLOAD_TOO_LARGE -> 413
                TaskOperationFailureKind.UNAUTHENTICATED -> 401
                TaskOperationFailureKind.FORBIDDEN -> 403
                TaskOperationFailureKind.NOT_FOUND -> 404
                TaskOperationFailureKind.CONFLICT -> 409
                TaskOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity
            .status(status)
            .body(TaskErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
    )
    fun malformed(failure: Exception) =
        ResponseEntity.badRequest().body(TaskErrorResponse("TASK_INVALID_INPUT", "Request is invalid", invalidField(failure)))

    /**
     * A multipart body that could not be parsed. One over the server's multipart limit is a file over the Task limit,
     * whether Spring reports it as [MaxUploadSizeExceededException] or as a plain [MultipartException] around
     * Tomcat's size failure.
     */
    @ExceptionHandler(MultipartException::class)
    fun multipart(failure: MultipartException) =
        if (failure.exceedsUploadLimit()) {
            ResponseEntity.status(413).body(TaskErrorResponse("TASK_MEDIA_TOO_LARGE", "Media exceeds configured size limit"))
        } else {
            ResponseEntity.badRequest().body(TaskErrorResponse("TASK_INVALID_INPUT", "Request is invalid"))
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

    private fun MultipartException.exceedsUploadLimit() =
        generateSequence<Throwable>(this) { it.cause }.any { it is MaxUploadSizeExceededException || it is SizeException }
}
