package com.diid.stayflow.analytic.domain.port.outbound

import com.diid.stayflow.analytic.domain.model.BpmnProcessDefinition
import com.diid.stayflow.analytic.domain.model.BpmnProcessSummary

interface BpmnProcessRepository {
    /** Every process that has an active definition, by name. */
    fun activeProcesses(): List<BpmnProcessSummary>

    /** Version of the definition new cases of [processId] follow, or null when none is active. */
    fun activeVersion(processId: String): Int?

    /** The definition of [processId] at [version], active or not, or null when it does not exist. */
    fun definition(
        processId: String,
        version: Int,
    ): BpmnProcessDefinition?
}
