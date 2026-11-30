package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind
import com.diid.stayflow.guest.domain.exception.guestNotFound

class CheckinHandoffAccess(
    private val authorization: GuestAuthorization,
    private val accommodations: GuestAccommodations,
) {
    fun require(
        actor: GuestActor,
        accommodationId: String,
    ) {
        if (actor.type !in setOf("STAFF", "OWNER")) {
            throw GuestFailure("GUEST_FORBIDDEN", GuestFailureKind.FORBIDDEN, "Reception access is required")
        }
        authorization.require(actor, accommodationId, GuestAccess.CHECKIN_GROUP_READ)
        authorization.require(actor, accommodationId, "booking.stay.check_in")
        if (accommodations.find(accommodationId)?.open != true) guestNotFound()
    }
}
