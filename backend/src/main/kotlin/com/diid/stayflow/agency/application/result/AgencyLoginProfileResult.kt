package com.diid.stayflow.agency.application.result

/** Internal Authentication contract only; the password lives on Authentication's login identity. */
data class AgencyLoginProfileResult(
    val id: String,
    val email: String,
    val active: Boolean,
    val name: String,
    val phone: String?,
)
