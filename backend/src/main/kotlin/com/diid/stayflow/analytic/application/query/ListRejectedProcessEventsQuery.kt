package com.diid.stayflow.analytic.application.query

data class ListRejectedProcessEventsQuery(
    val accommodationId: String,
    val afterEventId: String? = null,
    val limit: Int = 50,
)
