package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.ReadBpmnProcessDefinitionUseCase
import com.diid.stayflow.analytic.application.query.ReadBpmnProcessDefinitionQuery
import com.diid.stayflow.analytic.application.result.BpmnProcessDefinitionResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository

/** Any existing version is served, inactive ones included: events of cases started on an older version still arrive. */
class ReadBpmnProcessDefinitionService(
    private val processes: BpmnProcessRepository,
    private val boundary: AnalyticBoundary,
) : ReadBpmnProcessDefinitionUseCase {
    override fun execute(query: ReadBpmnProcessDefinitionQuery): BpmnProcessDefinitionResult =
        boundary.execute {
            analyticRequire(
                query.processId.isNotBlank() && query.version >= 1,
                AnalyticFailureKind.INVALID_INPUT,
                "Process ID and a positive version are required",
            )
            val definition = processes.definition(query.processId, query.version)
            analyticRequire(definition != null, AnalyticFailureKind.NOT_FOUND, "BPMN process definition does not exist")
            definition!!.let { BpmnProcessDefinitionResult(it.id, it.version, it.name, it.description, it.bpmnXml) }
        }
}
