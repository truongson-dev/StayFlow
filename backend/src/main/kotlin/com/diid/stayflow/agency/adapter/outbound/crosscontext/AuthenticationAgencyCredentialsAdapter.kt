package com.diid.stayflow.agency.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.invalid
import com.diid.stayflow.authentication.application.command.ChangeLoginEmailCommand
import com.diid.stayflow.authentication.application.command.CreateAgencyCredentialCommand
import com.diid.stayflow.authentication.application.port.inbound.ChangeLoginEmailUseCase
import com.diid.stayflow.authentication.application.port.inbound.CreateAgencyCredentialUseCase
import com.diid.stayflow.authentication.application.port.inbound.RevokeAgencySessionsUseCase
import com.diid.stayflow.authentication.application.result.AccountProvisioningException
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult

class AuthenticationAgencyCredentialsAdapter(
    private val create: CreateAgencyCredentialUseCase,
    private val change: ChangeLoginEmailUseCase,
    private val revoke: RevokeAgencySessionsUseCase,
    private val locks: com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase,
) : AgencyCredentials {
    override fun prepareLocks(
        accountIds: List<String>,
        emails: List<String>,
    ) {
        val result =
            locks.execute(
                com.diid.stayflow.authentication.application.command.LockLoginIdentitiesCommand(
                    accountIds.map {
                        com.diid.stayflow.authentication.application.query
                            .ReadActorContextQuery("AGENCY", it, null)
                    },
                    emails,
                ),
            )
        if (result == LockLoginIdentitiesResult.STATE_CHANGED) {
            conflict("Member account changed; reload before editing", "AGENCY_ACCOUNT_CHANGED")
        }
    }

    override fun create(
        agencyId: String,
        email: String,
        password: String,
    ) = rejecting { create.execute(CreateAgencyCredentialCommand(agencyId, email, password)).usesExistingLogin }

    override fun changeEmail(
        agencyId: String,
        email: String,
    ) = rejecting { change.execute(ChangeLoginEmailCommand("AGENCY", agencyId, null, email)) }

    override fun revoke(agencyId: String) = revoke.execute(agencyId)

    private fun <T> rejecting(action: () -> T): T =
        try {
            action()
        } catch (failure: AccountProvisioningException) {
            if (failure.code == "ACCOUNT_CONFLICT") conflict("Email is already in use", "AGENCY_EMAIL_EXISTS")
            invalid("Invalid email or password")
        }
}
