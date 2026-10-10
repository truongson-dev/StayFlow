package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.ReadProcessLoadUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadScope
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessMapLayoutReader
import com.diid.stayflow.analytic.application.port.outbound.ProcessReportSource
import com.diid.stayflow.analytic.application.query.ReadProcessLoadQuery
import com.diid.stayflow.analytic.application.result.ProcessLoadHourResult
import com.diid.stayflow.analytic.application.result.ProcessLoadResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessStepStandard
import com.diid.stayflow.analytic.domain.model.ProcessStepTone
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import java.time.Clock
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * The load of one process over the day: how many cases started in each hotel-local hour of the window and how well they
 * went. A case reads as its worst step measured against that step's processing standard, which DiFlow holds (the
 * hotel's hand-set standard included); a case none of whose steps has a standard has no tone.
 */
class ReadProcessLoadService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val processes: BpmnProcessRepository,
    private val layouts: ProcessMapLayoutReader,
    private val reports: ProcessReportSource,
    private val source: ProcessLoadSource,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
    private val timeZones: AnalyticAccommodationTimeZone? = null,
) : ReadProcessLoadUseCase {
    override fun read(query: ReadProcessLoadQuery): ProcessLoadResult =
        boundary.execute {
            authorization.require(identity.current(), query.accommodationId, ProcessMapAccess.PERMISSION)
            val zone = timeZones?.timeZone(query.accommodationId)?.let(ZoneId::of) ?: ZoneOffset.UTC
            val window = analyticWindow(clock.instant(), zone, query.days, query.fromDate, query.toDate)
            val from = window.from
            val until = window.until
            val version = processes.activeVersion(query.processId)
            analyticRequire(version != null, AnalyticFailureKind.NOT_FOUND, "Process is not active", "ANALYTIC_PROCESS_INACTIVE")
            val ends =
                processes
                    .definition(query.processId, version!!)
                    ?.let { layouts.read(it.bpmnXml).nodes }
                    .orEmpty()
                    .filter { it.type == END_EVENT }
                    .map { "${query.processId}/${it.id}" }
                    .toSet()
            val standards =
                reports
                    .standards(query.accommodationId, query.processId, version, from, until)
                    .orEmpty()
                    .filter { it.metricType == PROCESSING && (it.referenceSeconds ?: 0.0) > 0.0 }
                    .associate { it.elementId to ProcessStepStandard(it.referenceSeconds, it.warningBands) }
            val cases =
                source.cases(
                    ProcessLoadScope(query.accommodationId, query.processId, ends, standards.keys, from, until, MAX_CASES),
                )
            val counts = sortedMapOf<Int, IntArray>()
            cases.forEach { case ->
                val tone = ProcessStepTone.worst(case.visits.map { ProcessStepTone.against(it.seconds, standards[it.elementId]) })
                counts.getOrPut(case.startedAt.atZone(zone).hour) { IntArray(SLOTS) }[tone?.ordinal ?: NONE]++
            }
            ProcessLoadResult(
                query.processId,
                window.days,
                cases.size,
                counts.map { (hour, slot) ->
                    ProcessLoadHourResult(
                        hour,
                        slot[ProcessStepTone.GOOD.ordinal],
                        slot[ProcessStepTone.WATCH.ordinal],
                        slot[ProcessStepTone.WARN.ordinal],
                        slot[ProcessStepTone.BAD.ordinal],
                        slot[NONE],
                    )
                },
            )
        }

    companion object {
        /** The most cases one read folds, latest starts first: a bound on the work, far above a hotel's volume for 30 days. */
        const val MAX_CASES = 20000
        private const val END_EVENT = "endEvent"
        private const val PROCESSING = "PROCESSING"
        private val NONE = ProcessStepTone.entries.size
        private val SLOTS = NONE + 1
    }
}
