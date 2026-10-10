package com.diid.stayflow.dataimport.adapter.inbound.web.exception

import com.diid.stayflow.dataimport.adapter.inbound.web.response.DataImportErrorResponse
import com.diid.stayflow.dataimport.application.result.DataImportOperationException
import com.diid.stayflow.dataimport.application.result.DataImportOperationFailureKind
import com.diid.stayflow.dataimport.domain.model.ImportLimits
import com.fasterxml.jackson.databind.JsonMappingException
import org.apache.tomcat.util.http.fileupload.impl.SizeException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.transaction.TransactionTimedOutException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException
import org.springframework.web.multipart.MaxUploadSizeExceededException
import org.springframework.web.multipart.MultipartException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.dataimport.adapter.inbound.web"])
class DataImportExceptionHandler {
    @ExceptionHandler(DataImportOperationException::class)
    fun operation(failure: DataImportOperationException): ResponseEntity<DataImportErrorResponse> {
        val status =
            when (failure.kind) {
                DataImportOperationFailureKind.INVALID_INPUT -> 400
                DataImportOperationFailureKind.UNAUTHENTICATED -> 401
                DataImportOperationFailureKind.FORBIDDEN -> 403
                DataImportOperationFailureKind.NOT_FOUND -> 404
                DataImportOperationFailureKind.CONFLICT -> 409
                DataImportOperationFailureKind.PAYLOAD_TOO_LARGE -> 413
                DataImportOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity
            .status(status)
            .body(DataImportErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    /** A write that lost a race with another write elsewhere: nothing was kept. */
    @ExceptionHandler(DataIntegrityViolationException::class)
    fun constraint() = ResponseEntity.status(409).body(DataImportErrorResponse("DATA_IMPORT_CONFLICT", "Data changed concurrently; retry"))

    /** The import ran past its time limit; its transaction was rolled back, so nothing was kept. */
    @ExceptionHandler(TransactionTimedOutException::class)
    fun timedOut() =
        ResponseEntity.status(503).body(DataImportErrorResponse("DATA_IMPORT_TIMED_OUT", "The import took too long; nothing was saved"))

    /** A body over the server's multipart limit is still a file over this context's own limit. */
    @ExceptionHandler(MultipartException::class)
    fun multipart(failure: MultipartException): ResponseEntity<DataImportErrorResponse> =
        if (generateSequence<Throwable>(failure) { it.cause }.any { it is MaxUploadSizeExceededException || it is SizeException }) {
            ResponseEntity.status(413).body(
                DataImportErrorResponse(
                    "DATA_IMPORT_FILE_TOO_LARGE",
                    "The file is too large",
                    mapOf("maxBytes" to ImportLimits.MAX_FILE_BYTES),
                ),
            )
        } else {
            ResponseEntity.badRequest().body(DataImportErrorResponse("DATA_IMPORT_FILE_UNREADABLE", "The upload could not be read"))
        }

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<DataImportErrorResponse> {
        val field =
            when (failure) {
                is MethodArgumentTypeMismatchException -> {
                    failure.name
                }

                is MissingServletRequestParameterException -> {
                    failure.parameterName
                }

                is HttpMessageNotReadableException -> {
                    (failure.cause as? JsonMappingException)?.path?.mapNotNull { it.fieldName }?.joinToString(".")
                }

                else -> {
                    null
                }
            }?.takeIf { it.isNotBlank() }
        return ResponseEntity.badRequest().body(
            DataImportErrorResponse("DATA_IMPORT_INVALID_INPUT", "Request is invalid", field?.let { mapOf("field" to it) }),
        )
    }
}
