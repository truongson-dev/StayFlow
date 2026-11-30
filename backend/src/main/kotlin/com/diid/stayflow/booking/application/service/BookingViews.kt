package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingFolios
import com.diid.stayflow.booking.application.port.outbound.BookingGuestName
import com.diid.stayflow.booking.application.port.outbound.BookingGuests
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookerResult
import com.diid.stayflow.booking.application.result.BookingActorResult
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.application.result.BookingFolioResult
import com.diid.stayflow.booking.application.result.BookingOccupantResult
import com.diid.stayflow.booking.application.result.BookingRoomResult
import com.diid.stayflow.booking.application.result.BookingSummaryResult
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingOccupant
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.RoomBusinessState
import com.diid.stayflow.booking.domain.model.RoomBusinessStates
import com.diid.stayflow.booking.domain.model.StayName
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.DepositTarget

/** Read models shared by the queries and by every write, which answers with the booking as committed. */
class BookingViews(
    private val work: BookingUnitOfWork,
    private val bookings: BookingRepository,
    private val catalog: BookingRoomCatalog,
    private val guests: BookingGuests,
    private val folios: BookingFolios,
    private val access: BookingAccess,
    private val stayGuests: com.diid.stayflow.booking.application.port.outbound.BookingStayGuests,
    private val policies: BookingPolicies,
) {
    /**
     * Booking, rows and names in one read; billing's balance afterwards, outside any booking transaction, so a missing
     * folio cannot mark a caller's transaction rollback-only. The folio and the room prices are null for a caller without
     * `billing.folio.read` (decision I9), and so are the policy fees, priced with the policy as it stands.
     */
    fun detail(
        scope: BookingScope,
        bookingId: String,
    ): BookingDetailResult {
        val read = work.execute { core(scope, bookingId) }
        val core = companions(scope, read.detail, read.identities)
        if (!access.seesFolio(scope)) {
            return core.copy(
                roomsTotal = null,
                rooms = core.rooms.map { it.copy(baseAmount = null, roomTotal = null) },
                folio = null,
            )
        }
        val folio =
            folios.summary(scope.id, bookingId)?.let { BookingFolioResult(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) }
        return core.copy(
            folio = folio,
            depositTarget = folio?.let { depositTarget(scope, read) },
            folioLockedAt = read.booking.folioLockedAt,
        )
    }

    private fun depositTarget(
        scope: BookingScope,
        read: CoreRead,
    ): Long? {
        if (read.booking.status != BookingStatus.HOLD && read.booking.status != BookingStatus.CONFIRMED) return null
        return policies.depositPercent(scope.id)?.let { percent -> DepositTarget.of(read.rows.filter { it.status.charged }, percent) }
    }

    /** The page's rows, booker names and checkout requests are each read once for the whole page, never per booking. */
    fun summaries(
        scope: BookingScope,
        page: List<Booking>,
    ): List<BookingSummaryResult> {
        if (page.isEmpty()) return emptyList()
        val rows = bookings.rooms(scope.id, page.map { it.id }).groupBy { it.bookingId }
        val assigned =
            rows.values
                .flatten()
                .mapNotNull { it.roomId }
                .toSet()
        val codes = if (assigned.isEmpty()) emptyMap() else catalog.rooms(scope.id, assigned).associate { it.roomId to it.roomCode }
        val profiles = profiles(scope, page.flatMap { listOfNotNull(it.bookerGuestId, it.stayingGuestId) })
        val names = profiles.filterValues { it.fullName.isNotBlank() }.mapValues { it.value.fullName }
        val requested = bookings.guestCheckoutRequests(scope.id, page.filter { it.status == BookingStatus.CHECKED_IN }.map { it.id })
        val priced = access.seesFolio(scope)
        return page.map { booking ->
            val bookingRows = rows[booking.id].orEmpty()
            val counted = bookingRows.filter { it.status.charged }
            // B104: the rooms the booking holds or held, so a no-show or cancelled booking does not read "0 rooms". A
            // NO_SHOW row was still booked; a CANCELLED row counts only when it went with the cancelled booking (the
            // cancel stamps both in one transaction), never when it was removed earlier from a booking that carried on.
            val held =
                bookingRows.count {
                    it.status != BookingRoomStatus.CANCELLED ||
                        (booking.status == BookingStatus.CANCELLED && it.updatedAt == booking.cancelledAt)
                }
            BookingSummaryResult(
                booking.id,
                booking.code,
                booking.status.name,
                booking.source.name,
                booking.bookerGuestId,
                names[booking.bookerGuestId],
                booking.checkInAt,
                booking.checkOutAt,
                booking.holdExpiresAt,
                held,
                bookingRows.count { it.status == BookingRoomStatus.PENDING },
                if (priced) counted.sumOf { it.roomTotal } else null,
                booking.voucherCode,
                booking.version,
                booking.createdAt,
                requested[booking.id],
                booking.overdue(scope.now),
                booking.stayingGuestId?.let { names[it] },
                bookingRows
                    .filter { it.status == BookingRoomStatus.PENDING || it.status == BookingRoomStatus.IN_HOUSE }
                    .ifEmpty { bookingRows.filter { it.status != BookingRoomStatus.CANCELLED }.ifEmpty { bookingRows } }
                    .mapNotNull { codes[it.roomId] }
                    .distinct()
                    .sorted(),
                profiles[booking.bookerGuestId]?.erased == true,
                booking.stayingGuestId?.let { profiles[it]?.erased } == true,
            )
        }
    }

    /** Read-time states of contract 03 §3 for [roomIds] (null: every room) on the business day of `scope.now`. */
    fun businessStates(
        scope: BookingScope,
        roomIds: Set<String>?,
    ): Map<String, Set<RoomBusinessState>> {
        val today = scope.accommodation.today(scope.now)
        val from = scope.accommodation.startOf(today)
        val to = scope.accommodation.startOf(today.plusDays(1))
        return bookings
            .claims(scope.id, roomIds, from, to, null, scope.now)
            .groupBy { it.roomId }
            .mapValues { (_, claims) -> RoomBusinessStates.of(claims, scope.accommodation, scope.now) }
    }

    fun names(
        scope: BookingScope,
        guestIds: Collection<String>,
    ): Map<String, String> =
        profiles(scope, guestIds)
            .mapNotNull { (id, guest) -> guest.fullName.takeIf { it.isNotBlank() }?.let { id to it } }
            .toMap()

    /** The guest profiles of [guestIds] by id: name, contact and whether their personal data was deleted. */
    private fun profiles(
        scope: BookingScope,
        guestIds: Collection<String>,
    ): Map<String, BookingGuestName> {
        val ids = guestIds.toSet()
        if (ids.isEmpty()) return emptyMap()
        return guests.names(scope.id, ids).associateBy { it.guestId }
    }

    /**
     * C01: the name each of [rows] shows on the tape chart ([StayName]), keyed by booking room id. Only guest profile
     * names are read, the ones the booking detail shows every `booking.booking.read` caller; identity names, which need
     * `guest.identity.read`, never are. Occupants and profiles are each read once for the whole window.
     */
    fun stayNames(
        scope: BookingScope,
        shown: Collection<Booking>,
        rows: Collection<BookingRoom>,
    ): Map<String, StayName> {
        if (rows.isEmpty()) return emptyMap()
        val bookers = shown.associate { it.id to it.bookerGuestId }
        val occupants = stayGuests.occupants(scope.id, bookers.keys).groupBy { it.bookingRoomId }
        val ids = (occupants.values.flatten().mapNotNull { it.guestId } + bookers.values).toSet()
        val profiles = guests.names(scope.id, ids).associate { it.guestId to it.fullName }
        return rows.associate { row -> row.id to StayName.of(occupants[row.id].orEmpty(), bookers.getValue(row.bookingId), profiles) }
    }

    /**
     * An occupant without a guest profile (a companion) is named from its checked-in identity, read after the booking
     * transaction and only for a caller allowed to see identities (K10).
     */
    private fun companions(
        scope: BookingScope,
        detail: BookingDetailResult,
        identities: Map<String, String>,
    ): BookingDetailResult {
        val unnamed = detail.rooms.flatMap { it.occupants }.any { it.fullName == null && it.id in identities }
        if (!unnamed || !access.seesIdentityNames(scope)) return detail
        val names = guests.identityNames(scope.id, detail.id)
        if (names.isEmpty()) return detail
        return detail.copy(
            rooms =
                detail.rooms.map { room ->
                    room.copy(
                        occupants =
                            room.occupants.map { occupant ->
                                if (occupant.fullName !=
                                    null
                                ) {
                                    occupant
                                } else {
                                    occupant.copy(fullName = identities[occupant.id]?.let(names::get))
                                }
                            },
                    )
                },
        )
    }

    /** The detail, the booking and rows it was read from, and each occupant's identity id keyed by occupant id. */
    private class CoreRead(
        val detail: BookingDetailResult,
        val booking: Booking,
        val rows: List<BookingRoom>,
        val identities: Map<String, String>,
    )

    private fun core(
        scope: BookingScope,
        bookingId: String,
    ): CoreRead {
        val booking = bookings.find(scope.id, bookingId) ?: missing()
        val rows = bookings.rooms(scope.id, listOf(booking.id))
        val policy = policies.hold(scope.id)
        val occupants =
            stayGuests.occupants(scope.id, booking.id).groupBy { it.bookingRoomId }.mapValues { (_, people) ->
                people.sortedWith(compareByDescending<BookingOccupant> { it.isPrimary }.thenBy { it.id })
            }
        val profiles =
            guests
                .names(
                    scope.id,
                    occupants.values.flatten().mapNotNull { it.guestId } + listOfNotNull(booking.bookerGuestId, booking.stayingGuestId),
                ).associateBy { it.guestId }
        val names = profiles.filterValues { it.fullName.isNotBlank() }.mapValues { it.value.fullName }
        val seesContact = access.allows(scope, "guest.guest.read")

        fun contact(id: String) = BookerResult(id, names[id], profiles[id]?.phone?.takeIf { seesContact }, profiles[id]?.erased == true)
        val assigned = rows.mapNotNull { it.roomId }.toSet()
        val codes = if (assigned.isEmpty()) emptyMap() else catalog.rooms(scope.id, assigned).associate { it.roomId to it.roomCode }
        val detail =
            BookingDetailResult(
                booking.id,
                booking.accommodationId,
                booking.code,
                booking.status.name,
                booking.source.name,
                contact(booking.bookerGuestId),
                booking.checkInAt,
                booking.checkOutAt,
                booking.voucherCode,
                booking.holdExpiresAt,
                booking.note,
                booking.cancelReason,
                booking.confirmedAt,
                booking.checkedInAt,
                booking.checkedOutAt,
                booking.cancelledAt,
                booking.noShowAt,
                BookingActorResult(booking.createdBy.type, booking.createdBy.id),
                booking.version,
                booking.createdAt,
                booking.updatedAt,
                rows.filter { it.status.charged }.sumOf { it.roomTotal },
                rows.map { row ->
                    room(row, codes, occupants[row.id].orEmpty(), names)
                        .copy(
                            reinstatable = booking.roomReinstatable(row, scope.now, scope.accommodation, policy),
                            checkInReversible = booking.checkInReversible(row, scope.now, scope.accommodation, policy),
                        )
                },
                null,
                bookings.guestCheckoutRequests(scope.id, listOf(booking.id))[booking.id],
                reinstatable = booking.reinstatable(scope.now, scope.accommodation, policy),
                bookingForOther = booking.bookingForOther,
                stayingGuest = booking.stayingGuestId?.let(::contact),
            )
        return CoreRead(detail, booking, rows, occupants.values.flatten().associate { it.id to it.identityId })
    }

    private fun room(
        row: BookingRoom,
        codes: Map<String, String>,
        occupants: List<BookingOccupant>,
        names: Map<String, String>,
    ) = BookingRoomResult(
        row.id,
        row.roomTypeId,
        row.roomId,
        row.roomId?.let { codes[it] },
        row.ratePlan.name,
        row.baseAmount,
        row.roomTotal,
        row.status.name,
        row.reservationId,
        row.checkedInAt,
        row.checkedOutAt,
        occupants.map { occupant ->
            BookingOccupantResult(
                occupant.id,
                occupant.guestId,
                occupant.guestId?.let { names[it] },
                occupant.ageGroup.name,
                occupant.isPrimary,
                occupant.erased,
            )
        },
        checkoutRequestedAt = row.checkoutRequestedAt.takeIf { row.status == BookingRoomStatus.IN_HOUSE },
        nights = row.pricedDates.size.takeIf { row.ratePlan != RatePlan.HOUR && it > 0 },
        stayFrom = row.pricedDates.minOfOrNull { it.date },
        stayUntil = row.pricedDates.maxOfOrNull { it.date }?.plusDays(1),
    )
}
