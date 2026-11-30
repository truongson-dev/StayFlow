package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailure

/** Domain failures leave the context only as its public [BookingOperationException]. */
internal fun <T> bookingOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: BookingFailure) {
        throw BookingOperationException(
            failure.code,
            BookingOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    } catch (failure: ReservationFailure) {
        throw BookingOperationException(
            failure.code,
            BookingOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }

/** Maps stay failures to the public Booking contract without crossing a context boundary. */
internal fun <T> bookingStayOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: ReservationOperationException) {
        throw BookingOperationException(
            failure.code,
            BookingOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }
