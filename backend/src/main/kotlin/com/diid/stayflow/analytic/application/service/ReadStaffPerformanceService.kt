package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.ReadStaffPerformanceUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffDirectory
import com.diid.stayflow.analytic.application.port.outbound.StaffShiftSource
import com.diid.stayflow.analytic.application.port.outbound.StaffWorkInterval
import com.diid.stayflow.analytic.application.port.outbound.StaffWorkSource
import com.diid.stayflow.analytic.application.result.StaffLoadPoint
import com.diid.stayflow.analytic.application.result.StaffPerformance
import com.diid.stayflow.analytic.application.result.StaffPerformanceResult
import com.diid.stayflow.analytic.application.result.StaffWork
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.service.StaffUtilization
import com.diid.stayflow.analytic.domain.service.TimeSpan
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * Staff capacity and pace. Capacity is the share of a person's shift time they had work in hand; the work they took,
 * open or done, shows a quiet moment and the day alike.
 */
class ReadStaffPerformanceService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val directory: ProcessStaffDirectory,
    private val source: StaffWorkSource,
    private val shifts: StaffShiftSource,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
    private val timeZones: AnalyticAccommodationTimeZone? = null,
) : ReadStaffPerformanceUseCase {
    override fun read(
        accommodationId: String,
        days: Int?,
        fromDate: LocalDate?,
        toDate: LocalDate?,
    ): StaffPerformanceResult =
        boundary.execute {
            authorization.require(identity.current(), accommodationId, ProcessMapAccess.PERMISSION)
            val zone = timeZones?.timeZone(accommodationId)?.let(ZoneId::of) ?: ZoneOffset.UTC
            val window = analyticWindow(clock.instant(), zone, days, fromDate, toDate)
            val from = window.from
            val until = window.until
            val bucket =
                Duration.ofMinutes(
                    if (window.days == 1) {
                        15L
                    } else if (window.days <= 7) {
                        60L
                    } else {
                        360L
                    },
                )
            val work =
                source
                    .read(accommodationId, from, until)
                    .filter { it.endedAt != null || Duration.between(it.startedAt, until) <= STALE_OPEN }
                    .groupBy { it.staffId }
            val onShift = shifts.read(accommodationId, from, until).groupBy { it.staffId }
            val people = directory.read(accommodationId, until)
            StaffPerformanceResult(
                from,
                until,
                bucket.toMinutes().toInt(),
                people
                    .map { person ->
                        val own = work[person.id].orEmpty()
                        val open = own.filter { it.endedAt == null }
                        val done = own.filter { it.endedAt != null && it.endedAt >= from }
                        val utilization =
                            StaffUtilization.of(
                                onShift[person.id].orEmpty().map { TimeSpan(maxOf(it.startedAt, from), minOf(it.endsAt, until)) },
                                own.flatMap { held(it, until) },
                            )
                        val series = loadSeries(utilization, from, until, bucket)
                        StaffPerformance(
                            person.id,
                            person.name,
                            person.roleCodes,
                            person.onDuty,
                            person.shiftStartedAt,
                            person.shiftEndsAt,
                            open.size,
                            done.size,
                            done
                                .takeIf { it.isNotEmpty() }
                                ?.map {
                                    Duration
                                        .between(
                                            it.startedAt,
                                            it.endedAt,
                                        ).seconds
                                        .toDouble()
                                }?.average(),
                            utilization.percent(TimeSpan(maxOf(from, until - CURRENT), until)) ?: 0,
                            utilization.percent(TimeSpan(from, until)),
                            series.maxOfOrNull { it.loadPercent },
                            series,
                            open.sortedBy { it.startedAt }.map { it.work() },
                            done.sortedByDescending { it.endedAt }.take(RECENT).map { it.work() },
                        )
                    }.sortedWith(compareByDescending<StaffPerformance> { it.currentLoadPercent }.thenBy { it.name.lowercase() }),
            )
        }

    /** The task's own stretch with the time it stood paused taken out; an open task runs to [until]. */
    private fun held(
        item: StaffWorkInterval,
        until: Instant,
    ): List<TimeSpan> {
        val end = item.endedAt ?: until
        return StaffUtilization.without(
            TimeSpan(item.startedAt, end),
            item.pauses.map { TimeSpan(it.from, it.to ?: end) },
        )
    }

    /** One point per bucket in which the person was on shift; a bucket without shift time has no reading, not zero. */
    private fun loadSeries(
        utilization: StaffUtilization,
        from: Instant,
        until: Instant,
        bucket: Duration,
    ): List<StaffLoadPoint> =
        generateSequence(from) { it + bucket }
            .takeWhile { it < until }
            .mapNotNull { start ->
                utilization.percent(TimeSpan(start, minOf(start + bucket, until)))?.let { StaffLoadPoint(start, it) }
            }.toList()

    private fun StaffWorkInterval.work() = StaffWork(taskId, caseId, processId, elementId, startedAt, endedAt)

    companion object {
        private const val RECENT = 10

        /** The look back of the live reading. */
        private val CURRENT: Duration = Duration.ofHours(1)

        /** Work open longer than a shift was dropped or handed on without a closing event; it no longer counts as live. */
        private val STALE_OPEN: Duration = Duration.ofHours(12)
    }
}
