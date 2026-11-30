package com.diid.stayflow.staff.application.query

data class ReadWorkShiftContextQuery(
    val accommodationId: String,
    val staffId: String,
    val workShiftId: String? = null,
    val lock: Boolean = false,
)
