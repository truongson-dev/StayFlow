package com.diid.stayflow.property.application.port.outbound

import com.diid.stayflow.property.application.command.CustomerDetails
import com.diid.stayflow.property.application.result.AccommodationOwnerResult

/** The Owner account created for a customer, and whether its email already had a login. */
data class CreatedCustomer(
    val ownerId: String,
    val usesExistingLogin: Boolean,
)

interface PropertyCustomerAccounts {
    fun prepareLocks(
        agencyId: String,
        ownerId: String?,
        email: String?,
    )

    fun activeOwner(
        id: String,
        lock: Boolean,
    ): Boolean

    /**
     * Opens the customer's Owner account. An email that already signs in to StayFlow keeps its password: the Owner links to
     * that login and the typed password is ignored.
     */
    fun create(input: CustomerDetails): CreatedCustomer

    /** Contacts of these Owners by id; an unknown id is absent. */
    fun contacts(ownerIds: Set<String>): Map<String, AccommodationOwnerResult>
}
