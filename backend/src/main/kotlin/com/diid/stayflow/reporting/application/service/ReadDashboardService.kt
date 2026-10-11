package com.diid.stayflow.reporting.application.service

import com.diid.stayflow.reporting.application.port.inbound.ReadDashboardUseCase
import com.diid.stayflow.reporting.application.port.outbound.ReportingBookings
import com.diid.stayflow.reporting.application.port.outbound.ReportingFinance
import com.diid.stayflow.reporting.application.port.outbound.ReportingInventory
import com.diid.stayflow.reporting.application.port.outbound.ReportingProperty
import com.diid.stayflow.reporting.application.port.outbound.ReportingTasks
import com.diid.stayflow.reporting.application.port.outbound.ReportingUnitOfWork
import com.diid.stayflow.reporting.application.query.DashboardQuery
import com.diid.stayflow.reporting.application.result.DashboardResult
import com.diid.stayflow.reporting.domain.model.Dashboard
import com.diid.stayflow.reporting.domain.model.DashboardAttention
import com.diid.stayflow.reporting.domain.model.DashboardAttentionItem
import com.diid.stayflow.reporting.domain.model.DashboardAttentionKey
import com.diid.stayflow.reporting.domain.model.DashboardException
import com.diid.stayflow.reporting.domain.model.DashboardExceptionKey
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.service.DashboardCalculator

/**
 * KPI and revenue cover the 7 business dates ending at `date`, sources the 30 ending at it; room counts and the four
 * exceptions are the state at the time of the call. KPI available rooms leave out-of-order rooms out (B57) and the
 * revenue chart is the daily revenue report's revenue column and sources are the by-source report's rows (B38).
 */
class ReadDashboardService(
    private val work: ReportingUnitOfWork,
    private val access: ReportingAccess,
    private val runner: ReportRunner,
    private val bookings: ReportingBookings,
    private val property: ReportingProperty,
    private val tasks: ReportingTasks,
    private val finance: ReportingFinance,
    private val inventory: ReportingInventory,
) : ReadDashboardUseCase {
    override fun execute(query: DashboardQuery): DashboardResult =
        reportingOperation {
            work.execute {
                val scope = access.require(query.accommodationId, ReportingPermission.DASHBOARD_READ)
                val date = query.date ?: scope.today
                val week = ReportRange(date.minusDays(DashboardCalculator.KPI_DAYS - 1), date)
                val month = ReportRange(date.minusDays(DashboardCalculator.SOURCE_DAYS - 1), date)
                val rooms = property.rooms(scope.id)
                val open = tasks.open(scope.id, emptySet(), scope.now, null).openByCategory
                val exceptions =
                    listOf(
                        DashboardException(DashboardExceptionKey.HOUSEKEEPING_OPEN, open[HOUSEKEEPING] ?: 0),
                        DashboardException(DashboardExceptionKey.MAINTENANCE_OPEN, open[MAINTENANCE] ?: 0),
                        DashboardException(DashboardExceptionKey.DEBTS_UNSETTLED, finance.unsettledDebts(scope.id).size.toLong()),
                        DashboardException(
                            DashboardExceptionKey.STOCK_LOW,
                            inventory.stock(scope.id, date, date).count { it.active && it.low }.toLong(),
                        ),
                    )
                val stateCounts = bookings.attention(scope.id).groupingBy { it.state }.eachCount()
                val exceptionCounts = exceptions.associate { it.key.name to it.count }
                val requiredPermissions =
                    DashboardAttentionKey.entries.associateWith { key -> requiredPermission(key, date == scope.today) }
                val grantedPermissions =
                    requiredPermissions.values.distinct().associateWith { permission -> access.allows(scope, permission) }
                val attention =
                    DashboardAttention(
                        DashboardAttentionKey.entries.mapNotNull { key ->
                            val granted = grantedPermissions[requiredPermissions.getValue(key)] == true
                            if (!visible(key, scope.accommodation.native, granted)) return@mapNotNull null
                            DashboardAttentionItem(key, stateCounts[key.name]?.toLong() ?: exceptionCounts[key.name] ?: 0)
                        },
                    )
                Dashboard(
                    date,
                    DashboardCalculator.kpi(week, bookings.occupancy(scope.id, week.from, week.to), runner.availableRooms(scope, week)),
                    DashboardCalculator.rooms(rooms, bookings.roomBookings(scope.id)),
                    exceptions,
                    DashboardCalculator.revenue(week, runner.revenueDays(scope, week).days),
                    DashboardCalculator.sources(runner.revenueDays(scope, month).bookings),
                    attention,
                ).result()
            }
        }

    private fun requiredPermission(
        key: DashboardAttentionKey,
        today: Boolean,
    ): String =
        when (key) {
            DashboardAttentionKey.ARRIVING,
            DashboardAttentionKey.RESERVED,
            -> BOOKING_READ

            DashboardAttentionKey.DEPARTING,
            DashboardAttentionKey.OVERDUE,
            -> RESERVATION_READ

            DashboardAttentionKey.HOUSEKEEPING_OPEN,
            DashboardAttentionKey.MAINTENANCE_OPEN,
            -> TASK_READ

            DashboardAttentionKey.DEBTS_UNSETTLED -> DEBT_READ

            DashboardAttentionKey.STOCK_LOW -> if (today) INVENTORY_READ else ReportingPermission.REPORT_READ
        }

    private fun visible(
        key: DashboardAttentionKey,
        nativePms: Boolean,
        granted: Boolean,
    ): Boolean = granted && (key != DashboardAttentionKey.DEBTS_UNSETTLED || nativePms)

    private companion object {
        const val HOUSEKEEPING = "house-keeping"
        const val MAINTENANCE = "maintenance"
        const val BOOKING_READ = "booking.booking.read"
        const val RESERVATION_READ = "reservation.reservation.read"
        const val TASK_READ = "task.task.read"
        const val DEBT_READ = "finance.debt.read"
        const val INVENTORY_READ = "inventory.item.read"
    }
}
