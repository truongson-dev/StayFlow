package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.GuestCredentialUnavailable
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.booking.application.result.ReservationOperationFailureKind
import com.diid.stayflow.booking.domain.exception.ReservationFailure

/** Public consumers receive only application contracts, including operation failures. */
class ReservationBoundary {
    fun <T> execute(block: () -> T): T =
        try {
            block()
        } catch (failure: ReservationFailure) {
            throw ReservationOperationException(
                failure.code,
                ReservationOperationFailureKind.valueOf(failure.kind.name),
                failure.message ?: failure.code,
                failure.params,
            )
        } catch (_: GuestCredentialUnavailable) {
            throw ReservationOperationException(
                "GUEST_CREDENTIAL_UNAVAILABLE",
                ReservationOperationFailureKind.UNAVAILABLE,
                "Guest credentials are unavailable",
            )
        }
}
