package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.outbound.BillingPendingServices
import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.result.FolioAccountResult
import com.diid.stayflow.billing.application.result.FolioCoverResult
import com.diid.stayflow.billing.application.result.ReservationSettlementCheckResult
import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.FolioReservation
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.model.PaymentMode
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import java.time.Instant
import java.util.UUID

/** Answers which folio covers a stay for a kind of money. Writers take the row lock here. */
class ReservationFolios(
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val members: ReservationFolioRepository,
    private val stays: BillingStays,
    private val invoiceProtection: FolioInvoiceProtection,
    private val services: BillingPendingServices,
) {
    fun requireInvoiceChanges(
        state: FolioState,
        nextCharges: List<FolioCharge>,
    ) = invoiceProtection.requireUnchanged(state, nextCharges)

    /** The folio a money event writes to; without a room, the folio of the one room the booking can mean, else its only folio. */
    fun target(
        accommodationId: String,
        bookingId: String?,
        reservationId: String?,
        kind: MoneyKind,
        now: Instant,
    ): FolioState {
        val room = reservationId ?: soleRoom(accommodationId, bookingId ?: missing("Financial account not found"))
        if (room == null) return ledger.load(accommodationId, bookingId ?: missing("Financial account not found"), lock = true)
        if (members.find(accommodationId, room, kind) == null) {
            val stay = stays.find(accommodationId, room) ?: missing("Reservation not found")
            join(accommodationId, stay.bookingId ?: missing("Reservation folio not found"), room, now)
        }
        val state = state(accommodationId, room, kind, lock = true)
        if (bookingId != null && state.folio.bookingId != bookingId) missing("Reservation folio not found")
        return state
    }

    /** Of a booking's [states], the folio that takes [reservationId]'s stay money. */
    fun covering(
        states: List<FolioState>,
        reservationId: String,
    ): FolioState {
        val covering = members.find(states.first().folio.accommodationId, reservationId, MoneyKind.STAY)?.folioId
        return states.firstOrNull { it.folio.id == covering } ?: missing("Reservation not found")
    }

    /** Whether a room other than [rooms] still counts on what [state] holds. */
    fun heldForOthers(
        state: FolioState,
        rooms: Set<String>,
    ): Boolean {
        val accommodationId = state.folio.accommodationId
        return members.members(accommodationId, state.folio.id).map { it.reservationId }.distinct().any { room ->
            room !in rooms && stays.find(accommodationId, room)?.status !in GIVEN_UP_STAYS
        }
    }

    /** A service order on a booking of several rooms belongs to one of them, so it reaches that room's folio and bill. */
    fun requireRoomNamed(
        accommodationId: String,
        bookingId: String,
    ) {
        if (ledger.folios(accommodationId, bookingId).isEmpty()) return
        soleRoom(accommodationId, bookingId) ?: conflict("A service order on this booking names a room", "BILLING_ORDER_ROOM_REQUIRED")
    }

    /** The room money of a booking can only mean: its one room, or the one that was not given up. */
    private fun soleRoom(
        accommodationId: String,
        bookingId: String,
    ): String? {
        val all = ledger.folios(accommodationId, bookingId).map { it.id }.toSet()
        val rooms = members.membersForFolios(accommodationId, all).map { it.reservationId }.distinct()
        return rooms.singleOrNull()
            ?: rooms
                .mapNotNull { stays.find(accommodationId, it) }
                .filter { it.bookingId == bookingId && it.status in KEPT_STAYS }
                .singleOrNull()
                ?.id
    }

    /** A room that joins a group takes the group's shape: its one folio, a folio of its own, or the shared one plus its own for services. */
    fun join(
        accommodationId: String,
        bookingId: String,
        reservationId: String,
        now: Instant,
    ) {
        val all = ledger.folios(accommodationId, bookingId, lock = true)
        val covers = members.membersForFolios(accommodationId, all.map { it.id }.toSet())

        fun cover(
            folio: Folio,
            kind: MoneyKind,
        ) = attach(FolioReservation(accommodationId, folio.id, reservationId, kind))

        fun newFolio() = Folio.open(UUID.randomUUID().toString(), accommodationId, bookingId, now).also(folios::insert)
        val first = all.firstOrNull() ?: missing("Folio not found")
        first.requireOpen()
        when (PaymentMode.of(covers)) {
            PaymentMode.SHARED_ALL -> {
                cover(first, MoneyKind.STAY)
                cover(first, MoneyKind.SERVICE)
            }

            PaymentMode.SEPARATE -> {
                val own = newFolio()
                cover(own, MoneyKind.STAY)
                cover(own, MoneyKind.SERVICE)
            }

            PaymentMode.SHARED_STAY -> {
                val shared = covers.first { it.kind == MoneyKind.STAY && covers.count { other -> other.folioId == it.folioId } > 1 }.folioId
                cover(all.first { it.id == shared }, MoneyKind.STAY)
                cover(newFolio(), MoneyKind.SERVICE)
            }
        }
    }

    /**
     * The room a charge belongs to: the one named, the only stay the folio can mean, or the booking's only stay when
     * walk-in companions share its folio. Several rooms are never guessed.
     */
    fun originOf(
        state: FolioState,
        named: String?,
    ): String {
        val accommodationId = state.folio.accommodationId
        val linked = members.members(accommodationId, state.folio.id).map { it.reservationId }.distinct()
        if (named != null) {
            if (named in linked) return named
            if (state.folio.bookingId == null || stays.find(accommodationId, named)?.bookingId != state.folio.bookingId) {
                missing("Reservation folio not found")
            }
            MoneyKind.entries.forEach { attach(FolioReservation(accommodationId, state.folio.id, named, it)) }
            return named
        }
        return linked.singleOrNull()
            ?: linked.filter { stays.find(accommodationId, it)?.status in KEPT_STAYS }.singleOrNull()
            ?: bookingStayOf(state, linked)
            ?: invalidField("reservationId", "Name the room this charge belongs to")
    }

    private fun bookingStayOf(
        state: FolioState,
        linked: List<String>,
    ): String? {
        val bookingId = state.folio.bookingId ?: return null
        return linked
            .filter { id ->
                val stay = stays.find(state.folio.accommodationId, id)
                stay?.bookingId == bookingId && stay.status in KEPT_STAYS
            }.singleOrNull()
    }

    /** The room that carries a line of the booking as a whole: its primary stay, else its first linked stay. */
    fun firstRoomOf(state: FolioState): String =
        state.folio.primaryReservationId
            ?: members.members(state.folio.accommodationId, state.folio.id).minOfOrNull { it.reservationId }
            ?: invalidField("reservationId", "Name the room this charge belongs to")

    /** The kind of a manual line on [state] for [origin]: what the folio covers that room for. */
    fun kindOn(
        state: FolioState,
        origin: String,
    ): MoneyKind =
        members
            .members(state.folio.accommodationId, state.folio.id)
            .filter { it.reservationId == origin }
            .minOfOrNull { it.kind }
            ?: missing("Reservation folio not found")

    /** Refuses a room the folio does not cover. */
    fun requireCovered(
        state: FolioState,
        reservationId: String,
    ) {
        if (members.members(state.folio.accommodationId, state.folio.id).none { it.reservationId == reservationId }) {
            missing("Reservation folio not found")
        }
    }

    fun state(
        accommodationId: String,
        reservationId: String,
        kind: MoneyKind,
        lock: Boolean = false,
    ): FolioState {
        val member = members.find(accommodationId, reservationId, kind) ?: missing("Reservation folio not found")
        return ledger.byId(accommodationId, member.folioId, lock)
    }

    /** The folios covering a stay: one, or two in "Trả chung - lưu trú". */
    fun states(
        accommodationId: String,
        reservationId: String,
        lock: Boolean = false,
    ): List<FolioState> =
        members
            .forReservation(accommodationId, reservationId)
            .map { it.folioId }
            .distinct()
            .sorted()
            .map { ledger.byId(accommodationId, it, lock) }
            .ifEmpty { missing("Reservation folio not found") }

    fun attach(member: FolioReservation) {
        members.attach(member)
        if (members.find(member.accommodationId, member.reservationId, member.kind)?.folioId != member.folioId) {
            conflict("Reservation already belongs to another folio", "BILLING_RESERVATION_FOLIO_CONFLICT")
        }
    }

    fun result(
        state: FolioState,
        receivables: BillingReceivables,
    ): FolioAccountResult =
        FolioAccountResult(
            state.result().copy(
                settledReceivableRefundSources = state.receivableRefundSources(receivables),
                pendingCashAmount = pendingCash(state),
            ),
            members.members(state.folio.accommodationId, state.folio.id).groupBy { it.reservationId }.map { (room, covers) ->
                FolioCoverResult(room, covers.map { it.kind.name })
            },
        )

    /** Only SERVICE membership owns collected service cash, including independent walk-ins on a shared folio. */
    fun pendingCash(state: FolioState): Long =
        services
            .read(
                state.folio.accommodationId,
                members
                    .members(state.folio.accommodationId, state.folio.id)
                    .filter { it.kind == MoneyKind.SERVICE }
                    .map { it.reservationId }
                    .toSet(),
                emptySet(),
            ).pendingCashAmount

    fun mode(state: FolioState): PaymentMode {
        val accommodationId = state.folio.accommodationId
        val bookingId = state.folio.bookingId ?: return PaymentMode.SHARED_ALL
        return PaymentMode.of(members.membersForFolios(accommodationId, ledger.folios(accommodationId, bookingId).map { it.id }.toSet()))
    }

    fun requireSettled(
        accommodationId: String,
        reservationId: String,
    ) {
        states(accommodationId, reservationId, lock = true)
            .map {
                check(it, reservationId)
            }.firstOrNull { it.mustSettle && it.balance != 0L }
            ?.let {
                conflict("Settle or refund this account before departure", "BILLING_RESERVATION_UNSETTLED", mapOf("balance" to it.balance))
            }
    }

    fun check(
        accommodationId: String,
        reservationId: String,
    ): ReservationSettlementCheckResult =
        states(accommodationId, reservationId, lock = true).map { check(it, reservationId) }.nextToSettle()

    private fun check(
        state: FolioState,
        reservationId: String,
    ): ReservationSettlementCheckResult =
        settlementCheck(state, members.members(state.folio.accommodationId, state.folio.id).map { it.reservationId }, reservationId) {
            (stays.find(state.folio.accommodationId, it) ?: missing("Reservation not found")).status
        }

    private companion object {
        val GIVEN_UP_STAYS = setOf("CANCELLED", "NO_SHOW")

        /** Stays that were not given up; a folio that kept only one of them can only mean that room. */
        val KEPT_STAYS = setOf("PENDING", "IN_HOUSE", "CHECKED_OUT")
    }
}

/** Whether a departing room has to clear [state]: only when no other room still stays on it. */
internal fun settlementCheck(
    state: FolioState,
    rooms: List<String>,
    reservationId: String,
    statusOf: (String) -> String,
): ReservationSettlementCheckResult {
    val distinct = rooms.distinct()
    val staying = distinct.any { it != reservationId && statusOf(it) in setOf("PENDING", "IN_HOUSE") }
    return ReservationSettlementCheckResult(state.folio.id, state.balance.balance, !staying, reservationId.takeIf { distinct.size == 1 })
}

/** Of the accounts a departure touches, the one to deal with next: what must be settled and is not, then what must be settled. */
internal fun List<ReservationSettlementCheckResult>.nextToSettle(): ReservationSettlementCheckResult =
    firstOrNull { it.mustSettle && it.balance != 0L } ?: firstOrNull { it.mustSettle } ?: first()
