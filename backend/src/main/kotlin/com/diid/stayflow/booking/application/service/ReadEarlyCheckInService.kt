package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadEarlyCheckInUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.query.BookingRoomQuery
import com.diid.stayflow.booking.application.result.EarlyCheckInResult
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.EarlyCheckInQuote

/**
 * Pricing's early check-in quote if [row] checked in now. Every room still PENDING pays its own (B78, as Mews consumes
 * its early check-in product once per reservation), whether or not another room of the booking checked in first. Null when the room cannot check in now:
 * not PENDING, or the booking does not allow it, before its arrival date included (B87, `BEFORE_ARRIVAL`).
 */
internal fun BookingSurcharges.earlyCheckIn(
    scope: BookingScope,
    booking: Booking,
    row: BookingRoom,
): EarlyCheckInQuote? =
    if (row.status == BookingRoomStatus.PENDING && booking.checkInOpen(scope.now, scope.accommodation)) {
        earlyCheckIn(scope.id, booking.checkInAt, booking.checkOutAt, scope.now, row.roomTypeId, row.ratePlan.name)
    } else {
        null
    }

/**
 * `GET .../bookings/{id}/rooms/{bookingRoomId}/early-check-in` (`booking.stay.check_in`): the surcharge the check-in
 * page shows before the clerk confirms, so it can be applied or waived like the late check-out one; `applicable` is
 * false when the room cannot check in now. A caller without `billing.folio.read` gets a positive amount as null
 * (decision I9).
 */
class ReadEarlyCheckInService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val surcharges: BookingSurcharges,
) : ReadEarlyCheckInUseCase {
    override fun execute(query: BookingRoomQuery): EarlyCheckInResult =
        bookingOperation {
            val scope = access.require(query.accommodationId, BookingPermission.STAY_CHECK_IN)
            val quote =
                work.execute {
                    val booking = bookings.find(scope.id, query.bookingId) ?: missing()
                    val row =
                        bookings.rooms(scope.id, listOf(booking.id)).firstOrNull { it.id == query.bookingRoomId }
                            ?: missing("Booking room not found")
                    surcharges.earlyCheckIn(scope, booking, row)
                }
            val amount = quote?.amount ?: 0L
            EarlyCheckInResult(
                quote != null,
                quote?.tier ?: NONE,
                quote?.scheduledCheckIn,
                quote?.earlyMinutes ?: 0L,
                if (amount > 0 && !access.seesFolio(scope)) null else amount,
                quote?.autoApplyToFolio ?: false,
            )
        }

    private companion object {
        const val NONE = "NONE"
    }
}
