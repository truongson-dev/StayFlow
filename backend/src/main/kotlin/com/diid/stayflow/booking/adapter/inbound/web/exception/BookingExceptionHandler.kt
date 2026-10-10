package com.diid.stayflow.booking.adapter.inbound.web.exception

import com.diid.stayflow.booking.adapter.inbound.web.BookingController
import com.diid.stayflow.booking.adapter.inbound.web.BookingStayController
import com.diid.stayflow.booking.adapter.inbound.web.CheckoutChatController
import com.diid.stayflow.booking.adapter.inbound.web.GuestCheckoutController
import com.diid.stayflow.booking.adapter.inbound.web.NativeReservationController
import com.diid.stayflow.booking.adapter.inbound.web.ReservationCheckoutChatController
import com.diid.stayflow.booking.adapter.inbound.web.response.BookingErrorResponse
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind
import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.fasterxml.jackson.databind.JsonMappingException
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MissingRequestHeaderException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(
    assignableTypes = [
        BookingController::class,
        BookingStayController::class,
        CheckoutChatController::class,
        GuestCheckoutController::class,
        NativeReservationController::class,
        ReservationCheckoutChatController::class,
    ],
)
class BookingExceptionHandler {
    @ExceptionHandler(BookingOperationException::class)
    fun operation(failure: BookingOperationException): ResponseEntity<BookingErrorResponse> {
        val status =
            when (failure.kind) {
                BookingOperationFailureKind.INVALID_INPUT -> 400
                BookingOperationFailureKind.UNAUTHENTICATED -> 401
                BookingOperationFailureKind.FORBIDDEN -> 403
                BookingOperationFailureKind.NOT_FOUND -> 404
                BookingOperationFailureKind.CONFLICT -> 409
                BookingOperationFailureKind.UNAVAILABLE -> 503
            }
        return ResponseEntity
            .status(status)
            .body(BookingErrorResponse(failure.code, failure.message ?: failure.code, failure.params.ifEmpty { null }))
    }

    /** Raised by the strict request deserializers before any use case runs. */
    @ExceptionHandler(BookingFailure::class)
    fun request(failure: BookingFailure) =
        operation(
            BookingOperationException(
                failure.code,
                BookingOperationFailureKind.valueOf(failure.kind.name),
                failure.message ?: failure.code,
                failure.params,
            ),
        )

    /** Last line behind the room locks, e.g. a concurrent writer hitting a unique index. */
    @ExceptionHandler(DataIntegrityViolationException::class)
    fun constraint() =
        ResponseEntity.status(409).body(BookingErrorResponse("BOOKING_CONFLICT", "A booking record changed concurrently; retry"))

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        MissingRequestHeaderException::class,
    )
    fun malformed(failure: Exception): ResponseEntity<BookingErrorResponse> {
        // Jackson wraps the failure a strict deserializer raised for its own field.
        val causes = generateSequence(failure.cause) { it.cause }
        causes.filterIsInstance<BookingFailure>().firstOrNull()?.let { return request(it) }
        causes.filterIsInstance<BookingOperationException>().firstOrNull()?.let { return operation(it) }
        return ResponseEntity.badRequest().body(BookingErrorResponse("BOOKING_INVALID_INPUT", "Request is invalid", invalidField(failure)))
    }

    /** Names the rejected request field when Spring or Jackson reports one. */
    private fun invalidField(failure: Exception): Map<String, Any>? =
        when (failure) {
            is MethodArgumentTypeMismatchException -> failure.name
            is MissingServletRequestParameterException -> failure.parameterName
            is MissingRequestHeaderException -> failure.headerName
            is HttpMessageNotReadableException -> (failure.cause as? JsonMappingException)?.fieldPath()
            else -> null
        }?.takeIf { it.isNotBlank() }?.let { mapOf("field" to it) }

    private fun JsonMappingException.fieldPath() = path.mapNotNull { it.fieldName }.joinToString(".")
}
