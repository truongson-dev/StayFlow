package com.diid.stayflow.analytic.application.query

data class ListProcessMapsQuery(
    val accommodationId: String,
    val includeInsights: Boolean = true,
)

data class ReadProcessMapQuery(
    val accommodationId: String,
    val processId: String,
    val includeInsights: Boolean = true,
)

data class WatchProcessActivityQuery(
    val accommodationId: String,
    val processId: String,
)
