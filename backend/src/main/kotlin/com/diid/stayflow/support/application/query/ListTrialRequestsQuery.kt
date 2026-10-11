package com.diid.stayflow.support.application.query

data class ListTrialRequestsQuery(
    val page: Int = 0,
    val size: Int = 20,
    val status: String? = null,
    val search: String? = null,
    val from: java.time.Instant? = null,
    val to: java.time.Instant? = null,
    val mine: Boolean = false,
)
