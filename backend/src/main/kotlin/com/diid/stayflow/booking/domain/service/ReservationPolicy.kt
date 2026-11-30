package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.model.ReservationAccommodation
import com.diid.stayflow.booking.domain.model.ReservationRoom
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.exception.reservationConflict as conflict
import com.diid.stayflow.booking.domain.exception.reservationInvalid as invalid
import com.diid.stayflow.booking.domain.exception.reservationMissing as missing

class ReservationPolicy {
    fun requireNonOverlapping(hasOverlappingReservation: Boolean) {
        if (hasOverlappingReservation) conflict("Room already has a reservation overlapping this stay", "RESERVATION_OVERLAP")
    }

    fun requireNoBookingHold(heldByBooking: Boolean) {
        if (heldByBooking) conflict("A booking holds the room over this stay", "RESERVATION_OVERLAP")
    }

    /**
     * Staff extend or close only a Guest QR stay directly. A priced stay closes through its booking or desk checkout
     * (decision B7'), and an external PMS hotel's arrival through the desk checkout or the PMS (T11).
     */
    fun requireStaffManaged(kind: StayKind) {
        if (kind.staffManaged) return
        if (kind.priced) conflict("A booking owns this stay; check it out through the booking", "RESERVATION_BOOKING_OWNED")
        conflict("This stay ends through its checkout", "RESERVATION_CHECKOUT_REQUIRED")
    }

    /** Decision K3: with StayFlow as the PMS a manual stay would hold a room without a booking or a folio. */
    fun requireManualStayAllowed(accommodation: ReservationAccommodation?) {
        if (accommodation?.nativePms == true) {
            conflict("StayFlow is this accommodation's PMS; create a booking to register a stay", "RESERVATION_NATIVE_PMS_BOOKING_REQUIRED")
        }
    }

    /**
     * A money-free arrival (decision T11) takes no money term: no rate plan, shared folio or early check-in surcharge,
     * since the hotel's external PMS keeps every amount. Waiving the surcharge (`false`) asks for no money, so a client
     * that always answers it is still served.
     */
    fun requireMoneyFreeArrival(
        ratePlan: String?,
        sharedFolioId: String?,
        earlySurcharge: Boolean?,
    ) {
        if (ratePlan != null || sharedFolioId != null || earlySurcharge == true) noFolio()
    }

    /** A money-free stay's checkout (decision T11) records no extras, folio review or late surcharge decision. */
    fun requireMoneyFreeCheckout(
        extras: Boolean,
        reviewed: Boolean,
        lateSurcharge: Boolean?,
    ) {
        if (extras || reviewed || lateSurcharge != null) noFolio()
    }

    private fun noFolio(): Nothing =
        conflict(
            "The accommodation's external PMS keeps this stay's money; StayFlow records no amount for it",
            "RESERVATION_PMS_EXTERNAL_NO_FOLIO",
        )

    fun requireScope(
        scopeId: String,
        accommodation: ReservationAccommodation?,
        room: ReservationRoom?,
    ) {
        if (scopeId.isBlank()) invalid("Accommodation identifier must not be blank")
        if (accommodation?.id != scopeId || room?.accommodationId != scopeId) missing()
    }

    fun requireAvailable(
        scopeId: String,
        accommodation: ReservationAccommodation?,
        room: ReservationRoom?,
    ) {
        requireScope(scopeId, accommodation, room)
        if (accommodation?.available != true || room?.available != true) {
            conflict("Accommodation and room must be active", "RESERVATION_ROOM_UNAVAILABLE")
        }
    }
}
