package com.diid.stayflow.agency.application.command

data class CreateAgencyMemberCommand(
    val name: String,
    val email: String,
    val password: String,
    val role: String,
    val phone: String? = null,
)
