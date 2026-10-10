package com.diid.stayflow.agency.application.query

data class ReadAgencyIdentityContextQuery(
    val id: String? = null,
    val email: String? = null,
    val lock: Boolean = false,
)
