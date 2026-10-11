package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.outbound.ProcessGraphReader
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessGraph
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import java.util.concurrent.ConcurrentHashMap

/** The graph of a process version. A published version never changes, so a graph is read once and kept; a failed read is not. */
class ProcessGraphs(
    private val processes: BpmnProcessRepository,
    private val reader: ProcessGraphReader,
) {
    private val graphs = ConcurrentHashMap<Pair<String, Int>, ProcessGraph>()

    fun of(
        processId: String,
        version: Int,
    ): ProcessGraph {
        graphs[processId to version]?.let { return it }
        val definition = processes.definition(processId, version)
        analyticRequire(definition != null, AnalyticFailureKind.NOT_FOUND, "Process definition not found", "ANALYTIC_PROCESS_NOT_FOUND")
        return reader.read(processId, version, definition!!.bpmnXml).also { graphs[processId to version] = it }
    }
}
