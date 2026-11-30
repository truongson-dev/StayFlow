package com.diid.stayflow.reporting.application.service

import com.diid.stayflow.reporting.application.port.outbound.ReportingBilling
import com.diid.stayflow.reporting.application.port.outbound.ReportingBookings
import com.diid.stayflow.reporting.application.port.outbound.ReportingEinvoices
import com.diid.stayflow.reporting.application.port.outbound.ReportingFinance
import com.diid.stayflow.reporting.application.port.outbound.ReportingGuests
import com.diid.stayflow.reporting.application.port.outbound.ReportingInventory
import com.diid.stayflow.reporting.application.port.outbound.ReportingProperty
import com.diid.stayflow.reporting.application.port.outbound.ReportingStaff
import com.diid.stayflow.reporting.application.port.outbound.ReportingVouchers
import com.diid.stayflow.reporting.domain.model.Report
import com.diid.stayflow.reporting.domain.model.ReportDefinition
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.service.AccountRevenue
import com.diid.stayflow.reporting.domain.service.ReportBuilders
import com.diid.stayflow.reporting.domain.service.RevenueDay
import com.diid.stayflow.reporting.domain.service.RevenueRecognition
import com.diid.stayflow.reporting.domain.service.RoomAvailability
import java.time.LocalDate

/** [days] of a range, the range's room revenue per room type and the revenue each booking earned in it. */
data class RecognizedRevenue(
    val days: List<RevenueDay>,
    val roomByType: Map<String, Long>,
    val bookings: List<AccountRevenue>,
)

/** Reads the facts one report needs from their owning contexts and builds it; runs inside the caller's transaction. */
class ReportRunner(
    private val billing: ReportingBilling,
    private val bookings: ReportingBookings,
    private val finance: ReportingFinance,
    private val inventory: ReportingInventory,
    private val property: ReportingProperty,
    private val guests: ReportingGuests,
    private val vouchers: ReportingVouchers,
    private val einvoices: ReportingEinvoices,
    private val staff: ReportingStaff,
) {
    fun run(
        scope: ReportingScope,
        definition: ReportDefinition,
        range: ReportRange,
        lowStock: Boolean = false,
    ): Report =
        when (definition) {
            ReportDefinition.REVENUE_DAILY -> {
                ReportBuilders.revenueDaily(range, revenueDays(scope, range).days)
            }

            ReportDefinition.REVENUE_MONTHLY -> {
                ReportBuilders.revenueMonthly(range, revenueDays(scope, range).days)
            }

            ReportDefinition.OCCUPANCY -> {
                ReportBuilders.occupancy(range, bookings.occupancy(scope.id, range.from, range.to), availableRooms(scope, range))
            }

            ReportDefinition.BY_ROOM_TYPE -> {
                ReportBuilders.byRoomType(
                    range,
                    bookings.roomTypeNights(scope.id, range.from, range.to),
                    revenueDays(scope, range).roomByType,
                    property.roomTypes(scope.id),
                )
            }

            ReportDefinition.BY_SOURCE -> {
                ReportBuilders.bySource(range, revenueDays(scope, range).bookings)
            }

            ReportDefinition.SERVICES -> {
                ReportBuilders.services(range, inventory.serviceSales(scope.id, range.from, range.to))
            }

            ReportDefinition.INVENTORY -> {
                ReportBuilders.inventory(
                    range,
                    inventory.stock(scope.id, range.from, range.to).filter { !lowStock || (it.active && it.low) },
                )
            }

            ReportDefinition.GUESTS -> {
                val revenues = revenueDays(scope, range).bookings
                ReportBuilders.guests(range, revenues, guests.guests(scope.id, revenues.mapNotNull { it.account.bookerGuestId }.toSet()))
            }

            ReportDefinition.DEBTS -> {
                ReportBuilders.debts(range, finance.unsettledDebts(scope.id))
            }

            ReportDefinition.CASH_SHIFTS -> {
                val shifts = finance.cash(scope.id, range.from, range.to).closed
                val staffIds = shifts.filter { it.openedBy.type == STAFF }.map { it.openedBy.id }.toSet()
                ReportBuilders.cashShifts(range, shifts, staff.names(scope.id, staffIds))
            }

            ReportDefinition.VOUCHERS -> {
                ReportBuilders.vouchers(range, vouchers.usage(scope.id, range.from, range.to))
            }

            ReportDefinition.TAX -> {
                ReportBuilders.tax(range, einvoices.invoices(scope.id, range.from, range.to, null).issued)
            }
        }

    /**
     * B38 revenue of each business date of [range]: room revenue per stay date, other lines on their posting date
     * ([RevenueRecognition]); [RecognizedRevenue.roomByType] splits the range's room revenue per room type and
     * [RecognizedRevenue.bookings] the range's revenue per booking.
     */
    fun revenueDays(
        scope: ReportingScope,
        range: ReportRange,
    ): RecognizedRevenue {
        val stays = bookings.stayRevenue(scope.id, range.from, range.to)
        val posted = billing.postedRevenue(scope.id, range.from, range.to, stays.map { it.accountId }.toSet())
        val facts =
            bookings
                .bookings(
                    scope.id,
                    stays.map { it.accountId }.toSet() + posted.lines.map { it.accountId },
                ).associateBy { it.id }
        return RecognizedRevenue(
            RevenueRecognition.days(range, stays, posted.lines, posted.rooms, facts),
            RevenueRecognition.roomByType(range, stays, facts),
            RevenueRecognition.bookings(range, stays, posted.lines, posted.rooms, facts),
        )
    }

    /** Active rooms of each business date of [range] less those out of order at its end (contract 08 §1, B57). */
    fun availableRooms(
        scope: ReportingScope,
        range: ReportRange,
    ): Map<LocalDate, Long?> {
        val accommodation = scope.accommodation
        val outOfOrder =
            property.outOfOrder(
                scope.id,
                accommodation.endOf(range.from.minusDays(1)),
                accommodation.endOf(range.to).plusSeconds(1),
            )
        return RoomAvailability.available(range.dates, property.rooms(scope.id), outOfOrder, accommodation)
    }

    private companion object {
        const val STAFF = "STAFF"
    }
}
