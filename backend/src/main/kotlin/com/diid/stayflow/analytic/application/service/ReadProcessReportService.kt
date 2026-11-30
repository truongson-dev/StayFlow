package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.ReadProcessReportUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessReportSource
import com.diid.stayflow.analytic.application.result.ProcessReportResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

class ReadProcessReportService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val processes: BpmnProcessRepository,
    private val source: ProcessReportSource,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
    private val timeZones: AnalyticAccommodationTimeZone? = null,
) : ReadProcessReportUseCase {
    override fun read(
        accommodationId: String,
        processId: String,
        days: Int?,
        fromDate: LocalDate?,
        toDate: LocalDate?,
    ): ProcessReportResult =
        boundary.execute {
            authorization.require(identity.current(), accommodationId, ProcessMapAccess.PERMISSION)
            val version = processes.activeVersion(processId)
            analyticRequire(version != null, AnalyticFailureKind.NOT_FOUND, "Process is not active", "ANALYTIC_PROCESS_INACTIVE")
            val zone = timeZones?.timeZone(accommodationId)?.let(ZoneId::of)
            val window = analyticWindow(clock.instant(), zone ?: ZoneOffset.UTC, days, fromDate, toDate)
            val until = window.until
            // Without a hotel zone a recent span is plain elapsed time; a span by dates is always whole UTC days.
            val from =
                if (zone == null && days != null && fromDate == null &&
                    toDate == null
                ) {
                    until.minusSeconds(days * 24L * 60L * 60L)
                } else {
                    window.from
                }
            val snapshot = source.snapshot(accommodationId, processId, version!!, from, until)
            ProcessReportResult(
                version,
                from,
                until,
                snapshot?.rows.orEmpty(),
                available = snapshot != null,
                dailyRows = snapshot?.dailyRows.orEmpty(),
                caseDaily = snapshot?.caseDaily.orEmpty(),
                endDate = (zone?.let { until.atZone(it).toLocalDate() } ?: until.atZone(ZoneOffset.UTC).toLocalDate()).toString(),
                active = snapshot?.active.orEmpty(),
                standards = snapshot?.standards.orEmpty(),
            )
        }
}
