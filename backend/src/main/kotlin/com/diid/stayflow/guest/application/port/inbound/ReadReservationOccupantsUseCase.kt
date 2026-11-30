package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.ReservationOccupantsQuery
import com.diid.stayflow.guest.application.result.ReservationOccupantResult

/** Trusted consumer must authorize personal names before setting includeNames. */
fun interface ReadReservationOccupantsUseCase {
    fun execute(query: ReservationOccupantsQuery): List<ReservationOccupantResult>
}
