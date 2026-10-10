package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingGuestContact
import com.diid.stayflow.billing.application.port.outbound.BillingGuestContacts
import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase

/** The booker comes from Booking, their email from Guest and the hotel's name from Property; only what a mail shows leaves them. */
class GuestBillingContactsAdapter(
    private val bookings: ReadBookingForBillingUseCase,
    private val guests: ReadGuestSummariesUseCase,
    private val accommodations: ReadAccommodationContextUseCase,
) : BillingGuestContacts {
    override fun contact(
        accommodationId: String,
        bookingId: String,
    ): BillingGuestContact? =
        billingContext {
            val booking = bookings.execute(accommodationId, bookingId)
            val guest =
                booking?.let {
                    guests.execute(accommodationId, listOf(it.bookerGuestId)).firstOrNull { g ->
                        g.id == it.bookerGuestId
                    }
                }
            val email = guest?.email?.trim()?.takeIf { it.isNotEmpty() }
            val hotel = if (email == null) null else accommodations.execute(accommodationId)
            if (booking == null || guest == null || email == null || hotel == null) {
                null
            } else {
                BillingGuestContact(guest.fullName, email, hotel.name, booking.code)
            }
        }
}
