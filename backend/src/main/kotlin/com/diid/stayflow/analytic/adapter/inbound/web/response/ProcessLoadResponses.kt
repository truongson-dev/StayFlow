package com.diid.stayflow.analytic.adapter.inbound.web.response

data class ProcessLoadHourResponse(
    val hour: Int,
    val good: Int,
    val watch: Int,
    val warn: Int,
    val bad: Int,
    val none: Int,
)

data class ProcessLoadResponse(
    val processId: String,
    val days: Int,
    val totalCases: Int,
    val hours: List<ProcessLoadHourResponse>,
)
