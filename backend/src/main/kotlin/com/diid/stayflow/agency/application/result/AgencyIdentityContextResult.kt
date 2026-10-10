package com.diid.stayflow.agency.application.result

data class AgencyIdentityContextResult(
    val id: String,
    val email: String,
    val active: Boolean,
    val name: String,
    val phone: String?,
)
