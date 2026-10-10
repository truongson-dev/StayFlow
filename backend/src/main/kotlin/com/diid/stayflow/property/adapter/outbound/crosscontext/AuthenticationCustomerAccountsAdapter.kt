package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.command.CreateOwnerAccountCommand
import com.diid.stayflow.authentication.application.port.inbound.CreateOwnerAccountUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerContactsUseCase
import com.diid.stayflow.authentication.application.result.AccountProvisioningException
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult
import com.diid.stayflow.property.application.command.CustomerDetails
import com.diid.stayflow.property.application.port.outbound.CreatedCustomer
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.result.AccommodationOwnerResult
import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.invalid

class AuthenticationCustomerAccountsAdapter(
    private val create: CreateOwnerAccountUseCase,
    private val identities: com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase,
    private val owners: ReadOwnerContactsUseCase,
    private val locks: com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase,
) : PropertyCustomerAccounts {
    override fun prepareLocks(
        agencyId: String,
        ownerId: String?,
        email: String?,
    ) {
        val result =
            locks.execute(
                com.diid.stayflow.authentication.application.command.LockLoginIdentitiesCommand(
                    listOfNotNull(
                        com.diid.stayflow.authentication.application.query
                            .ReadActorContextQuery("AGENCY", agencyId, null),
                        ownerId?.let {
                            com.diid.stayflow.authentication.application.query
                                .ReadActorContextQuery("OWNER", it, null)
                        },
                    ),
                    listOfNotNull(email),
                ),
            )
        if (result == LockLoginIdentitiesResult.STATE_CHANGED) {
            conflict("Login identity changed; reload before editing")
        }
    }

    override fun contacts(ownerIds: Set<String>) =
        owners.execute(ownerIds).mapValues { (_, owner) -> AccommodationOwnerResult(owner.name, owner.email, owner.phone, owner.active) }

    override fun activeOwner(
        id: String,
        lock: Boolean,
    ) = identities
        .execute(
            com.diid.stayflow.authentication.application.query
                .ReadActorContextQuery("OWNER", id, null, lock),
        )?.active == true

    override fun create(input: CustomerDetails): CreatedCustomer =
        try {
            create
                .execute(CreateOwnerAccountCommand(input.name, input.email, input.phone, input.password))
                .let { CreatedCustomer(it.id, it.login.usesExistingLogin) }
        } catch (failure: AccountProvisioningException) {
            when (failure.code) {
                "ACCOUNT_CONFLICT" -> {
                    conflict("Customer email already exists", "PROPERTY_CUSTOMER_EMAIL_EXISTS")
                }

                "INVALID_EMAIL" -> {
                    invalid("Invalid customer email", "PROPERTY_CUSTOMER_EMAIL_INVALID", mapOf("field" to "customer.email"))
                }

                else -> {
                    invalid("Invalid customer details or password")
                }
            }
        }
}
