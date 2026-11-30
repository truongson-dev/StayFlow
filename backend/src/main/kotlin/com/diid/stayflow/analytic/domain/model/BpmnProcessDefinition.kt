package com.diid.stayflow.analytic.domain.model

/** One published BPMN definition version. Its XML never changes once published; a BPMN change is a new version. */
data class BpmnProcessDefinition(
    val id: String,
    val version: Int,
    val name: String,
    val description: String?,
    val bpmnXml: String,
)

/** An active definition as a process list names it, without its drawing. */
data class BpmnProcessSummary(
    val id: String,
    val version: Int,
    val name: String,
    val description: String?,
)
