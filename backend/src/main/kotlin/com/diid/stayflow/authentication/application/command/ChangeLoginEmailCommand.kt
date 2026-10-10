package com.diid.stayflow.authentication.application.command

/** Moves one Staff or Agency account's login to a new email, keeping its password. accommodationId scopes Staff only. */
data class ChangeLoginEmailCommand(
    val accountType: String,
    val accountId: String,
    val accommodationId: String?,
    val email: String,
)
