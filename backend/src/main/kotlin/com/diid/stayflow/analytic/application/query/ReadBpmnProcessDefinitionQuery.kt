package com.diid.stayflow.analytic.application.query

data class ReadBpmnProcessDefinitionQuery(
    val processId: String,
    val version: Int,
)
