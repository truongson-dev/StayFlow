package com.diid.stayflow.authentication.application.command

data class CreateAgencyCredentialCommand(
    val agencyId: String,
    val email: String,
    val password: String,
) {
    override fun toString() = "CreateAgencyCredentialCommand(agencyId=$agencyId, credentials=redacted)"
}
