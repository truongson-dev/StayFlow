package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.ResolveConsoleAccountsCommand
import com.diid.stayflow.authentication.application.result.ConsoleAccountsResult

fun interface ResolveConsoleAccountsUseCase {
    fun execute(command: ResolveConsoleAccountsCommand): ConsoleAccountsResult
}
