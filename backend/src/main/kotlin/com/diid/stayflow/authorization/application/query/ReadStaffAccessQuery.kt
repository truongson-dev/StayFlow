package com.diid.stayflow.authorization.application.query

data class ReadStaffAccessQuery(
    val staffId: String,
    val accommodationId: String,
)
