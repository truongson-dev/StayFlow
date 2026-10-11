package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceGuests
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase

/** Only the full name leaves guest; nothing of the profile is logged. */
class GuestEinvoiceAdapter(
    private val guests: ReadGuestSummariesUseCase,
) : EinvoiceGuests {
    override fun fullName(
        accommodationId: String,
        guestId: String,
    ): String? =
        einvoiceContext {
            guests
                .execute(accommodationId, listOf(guestId))
                .firstOrNull { it.id == guestId }
                ?.fullName
                ?.trim()
                ?.ifEmpty { null }
        }
}
