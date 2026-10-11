package com.diid.stayflow.analytic.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.PropertyNamingStrategies
import com.fasterxml.jackson.databind.annotation.JsonNaming

/** Snake case like the DiFlow event payload; a null description keeps its key. */
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy::class)
@JsonInclude(JsonInclude.Include.ALWAYS)
data class BpmnProcessDefinitionResponse(
    val processId: String,
    val processVersion: Int,
    val name: String,
    val description: String?,
    val bpmnXml: String,
)
