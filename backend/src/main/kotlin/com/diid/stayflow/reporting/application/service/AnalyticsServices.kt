package com.diid.stayflow.reporting.application.service

import com.diid.stayflow.reporting.application.port.inbound.ReadCashAnalyticsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadDemandAnalyticsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadGuestAnalyticsUseCase
import com.diid.stayflow.reporting.application.port.outbound.ReportingBookings
import com.diid.stayflow.reporting.application.port.outbound.ReportingFinance
import com.diid.stayflow.reporting.application.port.outbound.ReportingProperty
import com.diid.stayflow.reporting.application.port.outbound.ReportingStayArrivals
import com.diid.stayflow.reporting.application.port.outbound.ReportingStayGuests
import com.diid.stayflow.reporting.application.port.outbound.ReportingUnitOfWork
import com.diid.stayflow.reporting.application.query.AnalyticsQuery
import com.diid.stayflow.reporting.application.result.CashAnalyticsResult
import com.diid.stayflow.reporting.application.result.DemandAnalyticsResult
import com.diid.stayflow.reporting.application.result.GuestAnalyticsResult
import com.diid.stayflow.reporting.domain.exception.ReportingFailure
import com.diid.stayflow.reporting.domain.exception.ReportingFailureKind
import com.diid.stayflow.reporting.domain.model.AnalyticsPeriod
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.model.StayArrivalFact
import com.diid.stayflow.reporting.domain.service.AnalyticsStays
import com.diid.stayflow.reporting.domain.service.CashAnalyticsCalculator
import com.diid.stayflow.reporting.domain.service.DemandAnalyticsCalculator
import com.diid.stayflow.reporting.domain.service.GuestAnalyticsCalculator

/**
 * The Analytics page of the Console, three reads for the Owner and the manager of a hotel on the plan that includes
 * the Operations insights cluster (the entitlement is checked with the permission). Each reads the span the owner picked
 * in the hotel's time zone and, for the notices, the span of the same length before it ([AnalyticsPeriod]); the span is at
 * most a year, so a read is bounded whatever the age of the hotel. The figures are always read; the notices only when the
 * span has enough bookings or lines behind them.
 */
class ReadGuestAnalyticsService(
    private val work: ReportingUnitOfWork,
    private val access: ReportingAccess,
    private val arrivals: ReportingStayArrivals,
    private val guests: ReportingStayGuests,
) : ReadGuestAnalyticsUseCase {
    override fun execute(query: AnalyticsQuery): GuestAnalyticsResult =
        reportingOperation {
            work.execute {
                val scope = access.require(query.accommodationId, ReportingPermission.ANALYTICS_READ)
                val period = AnalyticsPeriod.of(query.from, query.to, scope.accommodation, scope.now)
                val now = arrivals.arrivals(scope.id, period.current.from, period.current.until)
                // The span before is only compared against in the notices, which need enough bookings in this one.
                val before =
                    if (AnalyticsStays.enough(now)) {
                        arrivals.arrivals(scope.id, period.previous.from, period.previous.until)
                    } else {
                        emptyList()
                    }
                GuestAnalyticsCalculator
                    .analytics(scope.accommodation, period, now, stayGuests(scope.id, now), before, stayGuests(scope.id, before))
                    .result()
            }
        }

    /** Only the guests of stays that happened are read: the others are in no chart of this page. */
    private fun stayGuests(
        accommodationId: String,
        stays: List<StayArrivalFact>,
    ) = guests.guests(accommodationId, AnalyticsStays.stayed(stays))
}

class ReadCashAnalyticsService(
    private val work: ReportingUnitOfWork,
    private val access: ReportingAccess,
    private val finance: ReportingFinance,
) : ReadCashAnalyticsUseCase {
    override fun execute(query: AnalyticsQuery): CashAnalyticsResult =
        reportingOperation {
            work.execute {
                val scope = access.require(query.accommodationId, ReportingPermission.ANALYTICS_READ)
                if (!scope.accommodation.native) {
                    throw ReportingFailure(
                        "REPORTING_PMS_MODE_EXTERNAL",
                        ReportingFailureKind.CONFLICT,
                        "An external PMS keeps the money; this hotel's cash flow is not analysed here",
                    )
                }
                val period = AnalyticsPeriod.of(query.from, query.to, scope.accommodation, scope.now)
                val now = finance.cashHours(scope.id, period.current.from, period.current.until)
                val before =
                    if (CashAnalyticsCalculator.enough(now)) {
                        finance.cashHours(scope.id, period.previous.from, period.previous.until)
                    } else {
                        emptyList()
                    }
                CashAnalyticsCalculator.analytics(period, now, before, finance.unsettledDebts(scope.id), scope.today).result()
            }
        }
}

class ReadDemandAnalyticsService(
    private val work: ReportingUnitOfWork,
    private val access: ReportingAccess,
    private val runner: ReportRunner,
    private val arrivals: ReportingStayArrivals,
    private val bookings: ReportingBookings,
    private val property: ReportingProperty,
) : ReadDemandAnalyticsUseCase {
    override fun execute(query: AnalyticsQuery): DemandAnalyticsResult =
        reportingOperation {
            work.execute {
                val scope = access.require(query.accommodationId, ReportingPermission.ANALYTICS_READ)
                // Occupancy and nights exist per night, so this tab reads whole hotel dates whatever the hours picked.
                val period = AnalyticsPeriod.of(query.from, query.to, scope.accommodation, scope.now).wholeDates()
                val range = ReportRange(period.firstDate, period.lastDate)
                DemandAnalyticsCalculator
                    .analytics(
                        scope.accommodation,
                        period,
                        arrivals.arrivals(scope.id, period.current.from, period.current.until),
                        bookings.occupancy(scope.id, range.from, range.to),
                        runner.availableRooms(scope, range),
                        bookings.roomTypeNights(scope.id, range.from, range.to),
                        property.roomTypes(scope.id),
                    ).result()
            }
        }
}
