package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.ReadProcessCasesUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseKey
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseRow
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseScope
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseSearch
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessMapLayoutReader
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffDirectory
import com.diid.stayflow.analytic.application.query.ReadProcessCasesQuery
import com.diid.stayflow.analytic.application.result.ProcessCaseElementResult
import com.diid.stayflow.analytic.application.result.ProcessCaseItemResult
import com.diid.stayflow.analytic.application.result.ProcessCaseListResult
import com.diid.stayflow.analytic.application.result.ProcessCaseVisitResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessCaseStatus
import com.diid.stayflow.analytic.domain.model.ProcessMapNode
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * Lists the cases of the hotel's processes from the BPMN event log alone, open ones first and then the ended ones, so
 * the board and its history read one record. What ends a case comes from the active definition's end events.
 */
class ReadProcessCasesService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val processes: BpmnProcessRepository,
    private val layouts: ProcessMapLayoutReader,
    private val directory: ProcessStaffDirectory,
    private val source: ProcessCaseSource,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
    private val timeZones: AnalyticAccommodationTimeZone? = null,
) : ReadProcessCasesUseCase {
    override fun read(query: ReadProcessCasesQuery): ProcessCaseListResult =
        boundary.execute {
            authorization.require(identity.current(), query.accommodationId, ProcessMapAccess.PERMISSION)
            val zone = timeZones?.timeZone(query.accommodationId)?.let(ZoneId::of) ?: ZoneOffset.UTC
            val window = analyticWindow(clock.instant(), zone, query.days, query.fromDate, query.toDate)
            val from = window.from
            val until = window.until
            analyticRequire(query.page in 0..MAX_PAGE && query.size in 1..MAX_SIZE, AnalyticFailureKind.INVALID_INPUT, "Invalid pagination")
            val text = query.search?.trim()?.takeIf { it.isNotEmpty() }
            analyticRequire(
                (text?.length ?: 0) <= MAX_SEARCH,
                AnalyticFailureKind.INVALID_INPUT,
                "Search is at most $MAX_SEARCH characters",
            )
            val status = ProcessCaseStatus.parseFilter(query.status)
            val active = processes.activeProcesses().filter { query.processId == null || it.id == query.processId }
            analyticRequire(active.isNotEmpty(), AnalyticFailureKind.NOT_FOUND, "Process is not active", "ANALYTIC_PROCESS_INACTIVE")
            val drawings =
                active.associate { process ->
                    process.id to processes.definition(process.id, process.version)?.let { layouts.read(it.bpmnXml).nodes }.orEmpty()
                }
            val ends =
                drawings
                    .flatMap { (processId, nodes) ->
                        nodes.filter { it.type == END_EVENT }.map { "$processId/${it.id}" }
                    }.toSet()
            val people = directory.read(query.accommodationId, until).associate { it.id to it.name }
            val scope =
                ProcessCaseScope(
                    query.accommodationId,
                    active.map { it.id }.toSet(),
                    ends,
                    drawings.filterValues { nodes -> nodes.none { it.type == END_EVENT } }.keys,
                    minOf(from, until.minus(OPEN_LOOKBACK)),
                    until,
                    from,
                )
            val search =
                text?.let { needle ->
                    val lower = needle.lowercase()
                    ProcessCaseSearch(
                        lower,
                        drawings.values
                            .flatten()
                            .filter { it.type != LANE && it.type != PARTICIPANT && it.matches(lower) }
                            .map { it.id }
                            .toSet(),
                        people.filterValues { it.lowercase().contains(lower) }.keys,
                    )
                }
            val found = source.page(scope, status, search, query.page, query.size)
            val visits = source.visits(query.accommodationId, found.items.map { ProcessCaseKey(it.processId, it.caseId) })
            val names = active.associate { it.id to it.name }
            ProcessCaseListResult(
                from,
                until,
                found.total,
                query.page,
                query.size,
                found.items.map { row ->
                    val nodes = drawings[row.processId].orEmpty().associateBy { it.id }
                    val trail = visits[ProcessCaseKey(row.processId, row.caseId)].orEmpty()
                    ProcessCaseItemResult(
                        row.caseId,
                        row.processId,
                        names.getValue(row.processId),
                        row.status,
                        row.startedAt,
                        row.endedAt,
                        row.duration(until),
                        row.lastElementId.takeIf { row.endedAt == null }?.let { ProcessCaseElementResult(it, nodes[it]?.name) },
                        row.abortReason,
                        worker(row.assigneeId, row.actorId, people),
                        worker(row.assigneeId, row.actorId, people)?.let(people::get),
                        row.taskId,
                        trail.size,
                        trail.takeLast(MAX_STEPS).map { visit ->
                            ProcessCaseVisitResult(
                                visit.elementId,
                                nodes[visit.elementId]?.name,
                                nodes[visit.elementId]?.type,
                                visit.startedAt,
                                visit.completedAt,
                                worker(visit.assigneeId, visit.actorId, people),
                                worker(visit.assigneeId, visit.actorId, people)?.let(people::get),
                            )
                        },
                    )
                },
            )
        }

    /** The assignee when there is one, otherwise whoever acted, as long as that is staff and not a guest. */
    private fun worker(
        assigneeId: String?,
        actorId: String?,
        people: Map<String, String>,
    ) = assigneeId ?: actorId?.takeIf(people::containsKey)

    private fun ProcessCaseRow.duration(now: Instant): Long? {
        val end = endedAt ?: now.takeIf { status == ProcessCaseStatus.RUNNING }
        return end?.let { maxOf(0L, Duration.between(startedAt, it).seconds) }
    }

    private fun ProcessMapNode.matches(needle: String) = id.lowercase().contains(needle) || name?.lowercase()?.contains(needle) == true

    companion object {
        const val MAX_SIZE = 50
        private const val MAX_PAGE = 100000
        private const val MAX_SEARCH = 80
        private const val MAX_STEPS = 40
        private const val END_EVENT = "endEvent"
        private const val LANE = "lane"
        private const val PARTICIPANT = "participant"

        /** An open case that has been silent longer than this is no longer looked for; ended cases are bounded by the day range. */
        private val OPEN_LOOKBACK: Duration = Duration.ofDays(30)
    }
}
