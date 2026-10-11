package com.diid.stayflow.reporting.application.service

import com.diid.stayflow.reporting.application.port.inbound.ReadNightAuditUseCase
import com.diid.stayflow.reporting.application.port.outbound.ReportingBookings
import com.diid.stayflow.reporting.application.port.outbound.ReportingEinvoices
import com.diid.stayflow.reporting.application.port.outbound.ReportingFinance
import com.diid.stayflow.reporting.application.port.outbound.ReportingProperty
import com.diid.stayflow.reporting.application.port.outbound.ReportingStays
import com.diid.stayflow.reporting.application.port.outbound.ReportingTasks
import com.diid.stayflow.reporting.application.port.outbound.ReportingUnitOfWork
import com.diid.stayflow.reporting.application.query.NightAuditQuery
import com.diid.stayflow.reporting.application.result.NightAuditResult
import com.diid.stayflow.reporting.domain.model.NightAuditFigures
import com.diid.stayflow.reporting.domain.model.ReportDefinition
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.service.NightAuditInput
import com.diid.stayflow.reporting.domain.service.NightAuditor
import com.diid.stayflow.reporting.domain.service.ReportBuilders
import java.time.LocalDate

/**
 * Checks the state at the time of the call; `date` is the business date whose earlier cash shifts must be closed. Its
 * figures are that date's row of the daily revenue and occupancy reports (B38), read through the same [runner].
 * R6-web-05: a closed date (before the hotel's today) is audited as of its end, local midnight of the next date, as
 * OPERA's and Cloudbeds' night audit closes the day: stays in house then past their check-out, house-keeping tasks
 * still open then, the shift open then and invoices pending since before then. Room statuses keep no history, so the
 * two room checks are left out of a closed date.
 */
class ReadNightAuditService(
    private val work: ReportingUnitOfWork,
    private val access: ReportingAccess,
    private val runner: ReportRunner,
    private val bookings: ReportingBookings,
    private val property: ReportingProperty,
    private val stays: ReportingStays,
    private val tasks: ReportingTasks,
    private val finance: ReportingFinance,
    private val einvoices: ReportingEinvoices,
) : ReadNightAuditUseCase {
    override fun execute(query: NightAuditQuery): NightAuditResult =
        reportingOperation {
            work.execute {
                val scope = access.require(query.accommodationId, ReportingPermission.NIGHT_AUDIT_READ)
                val date = query.date ?: scope.today
                val closed = date.isBefore(scope.today)
                val asOf = if (closed) scope.accommodation.endOf(date) else scope.now
                val openAt = asOf.takeIf { closed }
                val rooms = property.rooms(scope.id)
                val occupied = rooms.filter { it.active && it.status == NightAuditor.OCCUPIED }.map { it.id }.toSet()
                val stale = tasks.open(scope.id, setOf(HOUSEKEEPING), asOf.minus(NightAuditor.STALE_AFTER), openAt)
                val pending = einvoices.invoices(scope.id, date, date, asOf.minus(NightAuditor.STALE_AFTER))
                NightAuditor
                    .audit(
                        NightAuditInput(
                            date,
                            scope.now,
                            asOf,
                            rooms,
                            if (closed) bookings.overdueStays(scope.id, asOf) else bookings.roomBookings(scope.id),
                            if (closed) emptySet() else stays.roomsWithStay(scope.id, occupied, scope.now),
                            stale.stale,
                            finance.cash(scope.id, date, date, openAt).open,
                            pending.pending,
                            figures(scope, date),
                            stale.staleTotal,
                            pending.pendingTotal,
                            bookings.historyCoverage(scope.id, asOf),
                        ),
                    ).result()
            }
        }

    private fun figures(
        scope: ReportingScope,
        date: LocalDate,
    ): NightAuditFigures {
        val day = ReportRange(date, date)
        val revenue = runner.run(scope, ReportDefinition.REVENUE_DAILY, day).rows.single()
        val occupancy = runner.run(scope, ReportDefinition.OCCUPANCY, day).rows.single()
        return ReportBuilders.nightAuditFigures(
            revenue.filterValues { it is Long }.mapValues { it.value as Long },
            occupancy.filterValues { it != null }.mapValues { it.value!! },
        )
    }

    private companion object {
        const val HOUSEKEEPING = "house-keeping"
    }
}
