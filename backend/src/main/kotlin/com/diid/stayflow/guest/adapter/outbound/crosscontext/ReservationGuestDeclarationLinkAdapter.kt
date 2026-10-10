package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.RenderGuestDeclarationLinkUseCase
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.guest.application.port.outbound.GuestDeclarationLink
import com.diid.stayflow.guest.application.port.outbound.GuestDeclarationLinks
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind

/** Reservation owns the guest app URL and QR rendering; Guest only asks for its accommodation's page. */
class ReservationGuestDeclarationLinkAdapter(
    private val render: RenderGuestDeclarationLinkUseCase,
) : GuestDeclarationLinks {
    override fun render(accommodationId: String): GuestDeclarationLink {
        val link =
            try {
                render.execute(accommodationId)
            } catch (_: ReservationOperationException) {
                throw GuestFailure("GUEST_UNAVAILABLE", GuestFailureKind.UNAVAILABLE, "Pre-check-in link is unavailable")
            }
        return GuestDeclarationLink(link.url)
    }
}
