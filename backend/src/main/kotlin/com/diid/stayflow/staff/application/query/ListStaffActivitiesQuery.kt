package com.diid.stayflow.staff.application.query

import java.time.Instant

data class ListStaffActivitiesQuery(
    val accommodationId: String,
    val staffId: String? = null,
    val from: Instant? = null,
    val until: Instant? = null,
    val cursor: String? = null,
    val size: Int = 20,
)
