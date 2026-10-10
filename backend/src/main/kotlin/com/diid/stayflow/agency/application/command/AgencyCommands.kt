package com.diid.stayflow.agency.application.command

data class CreateAgencyCommand(
    val name: String,
    val email: String,
    val phone: String?,
    val password: String,
)

data class UpdateAgencyCommand(
    val id: String,
    val name: String,
    val email: String,
    val phone: String?,
)

data class ChangeAgencyStatusCommand(
    val id: String,
    val active: Boolean,
    val transferToAgencyId: String? = null,
)
