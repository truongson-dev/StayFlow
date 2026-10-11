package com.diid.stayflow.booking.domain.port.outbound

import com.diid.stayflow.booking.domain.model.AdmittedStay
import com.diid.stayflow.booking.domain.model.ExternalStay
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.model.StayWindow
import java.time.Instant

interface ManagedReservationRepository {
    /** Desk arrivals ([StayKind.WALK_IN], [StayKind.EXTERNAL]) still in house past their planned check-out. */
    fun overdueWindows(
        accommodationId: String,
        roomIds: Set<String>,
        now: Instant,
    ): List<StayWindow>

    /** The stay of any kind but [StayKind.GUEST_QR] once checked in; a Guest QR stay is never admitted. */
    fun findStay(
        accommodationId: String,
        reservationId: String,
        lock: Boolean = false,
    ): AdmittedStay?

    /** The accommodation's stays StayFlow prices ([StayKind.priced]) still in house, by room. */
    fun pricedInHouse(accommodationId: String): List<ManagedReservation>

    /** Stay code by id of the admitted [reservationIds] the accommodation has, whatever their status. */
    fun codes(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): Map<String, String>

    /** Updates the existing stay row; does not create a pre-arrival booking. */
    fun update(reservation: ManagedReservation)

    /** Checks the [StayKind.EXTERNAL] row registered in this transaction in, without any rate plan or price. */
    fun admit(stay: ExternalStay)

    fun list(
        accommodationId: String,
        inHouse: Boolean,
        offset: Int,
        limit: Int,
        checkoutPending: Boolean = false,
    ): List<AdmittedStay>
}
