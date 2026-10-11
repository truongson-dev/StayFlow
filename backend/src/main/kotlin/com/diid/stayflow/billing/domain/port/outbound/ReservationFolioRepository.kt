package com.diid.stayflow.billing.domain.port.outbound

import com.diid.stayflow.billing.domain.model.FolioReservation
import com.diid.stayflow.billing.domain.model.MoneyKind

/** Covers are read and written inside the enclosing locked-folio transaction. */
interface ReservationFolioRepository {
    fun membersForFolios(
        accommodationId: String,
        folioIds: Set<String>,
    ): List<FolioReservation>

    fun find(
        accommodationId: String,
        reservationId: String,
        kind: MoneyKind,
    ): FolioReservation?

    /** The covers of a room: one per kind of money. */
    fun forReservation(
        accommodationId: String,
        reservationId: String,
    ): List<FolioReservation>

    fun members(
        accommodationId: String,
        folioId: String,
    ): List<FolioReservation>

    fun attach(member: FolioReservation)

    /** Hands the cover of [reservationId] for [kind] over to [folioId]. */
    fun move(
        accommodationId: String,
        reservationId: String,
        kind: MoneyKind,
        folioId: String,
    )
}
