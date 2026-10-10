package com.diid.stayflow.authentication.application.command

class ResolveConsoleAccountsCommand(
    val email: String,
    val password: String,
) {
    override fun toString() = "ResolveConsoleAccountsCommand(credentials=redacted)"
}
