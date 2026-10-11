package com.diid.stayflow.property.domain.model

import java.time.LocalDate

/**
 * Money StayFlow still holds for an accommodation in native mode (decision T11b). An external-PMS hotel touches no money
 * in StayFlow, so leaving native mode while any of these is open would strand it; each list is what the owner settles first.
 */
data class NativePmsHolds(
    val inHouse: List<InHouseDue>,
    val pendingBookings: List<PendingBooking>,
    val deposits: List<HeldDeposit>,
    val balances: List<OpenBalance>,
    val openCashShift: OpenCashShiftHold?,
    val debts: List<UnsettledDebt>,
) {
    val clear: Boolean
        get() =
            inHouse.isEmpty() &&
                pendingBookings.isEmpty() &&
                deposits.isEmpty() &&
                balances.isEmpty() &&
                openCashShift == null &&
                debts.isEmpty()

    companion object {
        /**
         * Every priced stay in house holds, paid or not: only the native checkout ends it. Stays sharing a folio (a
         * booking's rooms, or walk-ins settled together) are one line with that folio's balance. A booking not yet checked
         * in holds, with or without money: an external PMS never sees it, so it is cancelled or checked in first. Any
         * other folio still owing or owed money holds too, whatever became of its booking (cancelled, no-show or checked
         * out) or its walk-ins: open money is open money.
         */
        fun of(facts: NativeMoneyFacts): NativePmsHolds {
            val byBooking = facts.folios.filter { it.bookingId != null }.associateBy { it.bookingId }
            val byReservation = facts.folios.flatMap { folio -> folio.reservationIds.map { it to folio } }.toMap()
            val inHouse =
                facts.inHouse
                    .groupBy { stay ->
                        (stay.bookingId?.let(byBooking::get) ?: byReservation[stay.reservationId])?.folioId
                            ?: stay.reservationId
                    }.map { (key, stays) ->
                        val folio = facts.folios.firstOrNull { it.folioId == key }
                        InHouseDue(
                            stays.map { it.roomId }.distinct(),
                            stays.map { it.reservationId },
                            stays.firstNotNullOfOrNull { it.bookingId },
                            folio?.balance,
                            folio?.folioId,
                        )
                    }
            val (withDeposit, withoutDeposit) =
                facts.awaitingArrival.partition { booking -> (byBooking[booking.bookingId]?.paid ?: 0L) > 0 }
            val deposits = withDeposit.map { HeldDeposit(it.bookingId, it.code, byBooking.getValue(it.bookingId).paid) }
            val pending = withoutDeposit.map { PendingBooking(it.bookingId, it.code) }
            // A booking awaiting arrival holds by its deposit alone: what it still owes is charged at its stay.
            val awaiting = facts.awaitingArrival.mapNotNull { byBooking[it.bookingId]?.folioId }
            val shown = inHouse.mapNotNull { due -> due.folioId } + awaiting
            val balances =
                facts.folios
                    .filter { it.balance != 0L && it.folioId !in shown }
                    .map { OpenBalance(it.folioId, it.bookingId, it.reservationIds, it.balance) }
            return NativePmsHolds(inHouse, pending, deposits, balances, facts.openCashShift, facts.debts)
        }
    }
}

/** What booking, billing and finance report for an accommodation; [NativePmsHolds.of] decides what holds. */
data class NativeMoneyFacts(
    val inHouse: List<PricedStayFact>,
    val awaitingArrival: List<AwaitingBookingFact>,
    val folios: List<OpenFolioFact>,
    val openCashShift: OpenCashShiftHold?,
    val debts: List<UnsettledDebt>,
)

/** A booking's or walk-in's stay in house; [bookingId] is null for a walk-in. */
data class PricedStayFact(
    val reservationId: String,
    val roomId: String,
    val bookingId: String?,
)

data class AwaitingBookingFact(
    val bookingId: String,
    val code: String,
)

data class OpenFolioFact(
    val folioId: String,
    val bookingId: String?,
    val reservationIds: List<String>,
    val paid: Long,
    val balance: Long,
)

/**
 * Rooms in house ([roomIds], of the stays [reservationIds]) on one folio ([folioId]) and what is still to collect on it
 * ("Còn phải thu"); a fully paid stay shows 0. [folioId] and [due] are null for a stay without an open folio.
 */
data class InHouseDue(
    val roomIds: List<String>,
    val reservationIds: List<String>,
    val bookingId: String?,
    val due: Long?,
    val folioId: String?,
)

/**
 * An open folio no stay in house or booking awaiting arrival shows, still owing ([balance] > 0) or owed (< 0) money: a
 * cancelled, no-show or checked-out booking's ([bookingId]) or departed walk-ins' ([reservationIds]).
 */
data class OpenBalance(
    val folioId: String,
    val bookingId: String?,
    val reservationIds: List<String>,
    val balance: Long,
)

/** A booking not yet checked in whose folio has taken no money: it still has to be cancelled or checked in. */
data class PendingBooking(
    val bookingId: String,
    val bookingCode: String,
)

/** A booking not yet checked in whose folio has taken money. */
data class HeldDeposit(
    val bookingId: String,
    val bookingCode: String,
    val paid: Long,
)

data class OpenCashShiftHold(
    val shiftId: String,
    val businessDate: LocalDate,
    val sequence: Int,
)

/** A receivable or payable not yet settled; [kind] is finance's debt kind. */
data class UnsettledDebt(
    val debtId: String,
    val code: String,
    val kind: String,
    val partyName: String,
    val remaining: Long,
)
