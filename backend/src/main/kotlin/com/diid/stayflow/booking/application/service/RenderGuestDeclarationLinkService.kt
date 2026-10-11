package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.RenderGuestDeclarationLinkUseCase
import com.diid.stayflow.booking.application.port.outbound.GuestEntryLinks
import com.diid.stayflow.booking.application.result.GuestDeclarationLinkResult

class RenderGuestDeclarationLinkService(
    private val qr: GuestEntryLinks,
    private val boundary: ReservationBoundary,
) : RenderGuestDeclarationLinkUseCase {
    override fun execute(accommodationId: String): GuestDeclarationLinkResult =
        boundary.execute {
            val rendered = qr.declaration(accommodationId)
            GuestDeclarationLinkResult(rendered)
        }
}
