package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.ProcessStandardMode
import com.diid.stayflow.analytic.application.command.UpdateProcessStandardCommand
import com.diid.stayflow.analytic.application.port.inbound.UpdateProcessStandardUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessStandardWriter
import com.diid.stayflow.analytic.application.port.outbound.ProcessStandardsEviction
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository

/** Only the Owner of the hotel decides what a step should take; reading stays with the process monitor permission. */
class UpdateProcessStandardService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val processes: BpmnProcessRepository,
    private val writer: ProcessStandardWriter,
    private val evictions: ProcessStandardsEviction,
    private val boundary: AnalyticBoundary,
) : UpdateProcessStandardUseCase {
    override fun update(command: UpdateProcessStandardCommand) =
        boundary.execute {
            val actor = identity.current()
            authorization.require(actor, command.accommodationId, ProcessMapAccess.PERMISSION)
            analyticRequire(actor.type == "OWNER", AnalyticFailureKind.FORBIDDEN, "Operation is not permitted", "ANALYTIC_ACCESS_DENIED")
            analyticRequire(command.elementId.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Choose a step")
            analyticRequire(command.metricType in METRICS, AnalyticFailureKind.INVALID_INPUT, "Choose waiting or processing")
            analyticRequire(
                (command.mode == ProcessStandardMode.MANUAL) == (command.manualSeconds != null),
                AnalyticFailureKind.INVALID_INPUT,
                "A manual standard needs a value; automatic takes none",
            )
            command.manualSeconds?.let {
                analyticRequire(it in 1..MAX_SECONDS, AnalyticFailureKind.INVALID_INPUT, "Standard must be between 1 second and 24 hours")
            }
            analyticRequire(
                processes.activeVersion(command.processId) == command.processVersion,
                AnalyticFailureKind.CONFLICT,
                "The process changed; reload before editing",
                "ANALYTIC_PROCESS_VERSION_CHANGED",
            )
            try {
                writer.write(command, actor.id)
            } finally {
                // A timed-out write may still have reached DiFlow: drop what was remembered either way, so colours follow it.
                evictions.evict(command.accommodationId, command.processId)
            }
        }

    private companion object {
        val METRICS = setOf("WAITING", "PROCESSING")
        const val MAX_SECONDS = 24 * 60 * 60
    }
}
