package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.GuestDeclarationLinkResult

/** Internal: the caller authorizes; Reservation only knows where the guest app lives and renders the QR. */
fun interface RenderGuestDeclarationLinkUseCase {
    fun execute(accommodationId: String): GuestDeclarationLinkResult
}
