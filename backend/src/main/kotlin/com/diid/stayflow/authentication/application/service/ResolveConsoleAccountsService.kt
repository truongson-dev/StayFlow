package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ResolveConsoleAccountsCommand
import com.diid.stayflow.authentication.application.port.inbound.ResolveConsoleAccountsUseCase
import com.diid.stayflow.authentication.application.port.outbound.AccountRoleContexts
import com.diid.stayflow.authentication.application.result.ConsoleAccountsResult
import com.diid.stayflow.authentication.application.result.ConsoleRoleResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.SignInEntrance

/**
 * Resolves choices only. Issuing OTP re-authenticates the selected role in its own use case.
 * A person with no role to enter gets the same failure as a wrong password, so the answer never tells them apart.
 */
class ResolveConsoleAccountsService(
    private val transaction: AuthenticationTransaction,
    private val credentials: CredentialAuthenticator,
    private val contexts: AccountRoleContexts,
) : ResolveConsoleAccountsUseCase {
    override fun execute(command: ResolveConsoleAccountsCommand) =
        transaction.execute {
            val roles =
                credentials
                    .roles(SignInEntrance.CONSOLE, command.email, command.password)
                    .ifEmpty { throw IdentityAuthenticationException() }
            ConsoleAccountsResult(
                roles.map { account ->
                    val context = contexts.describe(account)
                    ConsoleRoleResult(
                        account.subject.type.name,
                        context.hotelName,
                        context.otherHotelCount,
                        context.agencyName,
                        context.staffRoleCodes,
                    )
                },
            )
        }
}
