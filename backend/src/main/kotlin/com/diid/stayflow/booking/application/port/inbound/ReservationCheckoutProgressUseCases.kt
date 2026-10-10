package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.GuestCheckoutResult
import com.diid.stayflow.booking.application.result.ReservationCheckoutPreviewResult

interface ReadReservationCheckoutUseCase {
    fun read(
        accommodationId: String,
        reservationId: String,
    ): GuestCheckoutResult?
}

interface CancelReservationCheckoutUseCase {
    fun cancel(
        accommodationId: String,
        reservationId: String,
    )
}

/** Reception sends the stay's room to inspection before the fees; answers with the checkout preview. */
fun interface RequestReservationCheckoutInspectionUseCase {
    fun requestInspection(
        accommodationId: String,
        reservationId: String,
    ): ReservationCheckoutPreviewResult
}

/** Reception printed the invoice of the stay's checkout. */
fun interface PrintReservationCheckoutInvoiceUseCase {
    fun printInvoice(
        accommodationId: String,
        reservationId: String,
    )
}

/** Reception goes on to the fees without inspecting, cancelling a sent inspection still open; answers with the preview. */
fun interface SkipReservationCheckoutInspectionUseCase {
    fun skipInspection(
        accommodationId: String,
        reservationId: String,
    ): ReservationCheckoutPreviewResult
}
