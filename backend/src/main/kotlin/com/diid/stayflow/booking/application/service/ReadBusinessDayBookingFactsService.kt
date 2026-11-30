package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadBusinessDayBookingFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BusinessDayBookingFactsResult
import com.diid.stayflow.booking.application.result.BusinessDayBookingIssueResult
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingSearch
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import java.time.Instant

class ReadBusinessDayBookingFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val policies: BookingPolicies,
) : ReadBusinessDayBookingFactsUseCase {
    override fun execute(
        accommodationId: String,
        cutoff: Instant,
    ): BusinessDayBookingFactsResult =
        bookingOperation {
            work.execute {
                val scope = access.system(accommodationId, write = false)
                val policy = policies.hold(scope.id)
                val issues = mutableListOf<BusinessDayBookingIssueResult>()
                val occupied = mutableSetOf<String>()
                for (status in listOf(BookingStatus.HOLD, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN)) {
                    var page = 0
                    do {
                        val result = bookings.search(scope.id, BookingSearch(status, null, null, null, null, null, emptyList(), page, 100))
                        val rows = bookings.rooms(scope.id, result.items.map { it.id }).groupBy { it.bookingId }
                        for (booking in result.items) {
                            val rooms = rows[booking.id].orEmpty()
                            occupied += rooms.filter { it.status == BookingRoomStatus.IN_HOUSE }.mapNotNull { it.roomId }
                            if (rooms.any { it.status == BookingRoomStatus.IN_HOUSE } && booking.checkOutAt <= cutoff) {
                                issues += BusinessDayBookingIssueResult("departures", booking.id, booking.code)
                            }
                            if (booking.holdExpired(cutoff) || booking.noShowDue(cutoff, scope.accommodation, policy) ||
                                rooms.any { booking.roomNoShowDue(it, cutoff, scope.accommodation, policy) }
                            ) {
                                issues += BusinessDayBookingIssueResult("arrivals", booking.id, booking.code)
                            }
                        }
                        page++
                    } while (result.hasNext)
                }
                BusinessDayBookingFactsResult(issues, occupied)
            }
        }
}
