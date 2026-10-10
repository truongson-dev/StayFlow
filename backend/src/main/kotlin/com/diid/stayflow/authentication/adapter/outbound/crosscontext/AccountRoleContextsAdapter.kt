package com.diid.stayflow.authentication.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyDirectoryUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.authentication.application.port.outbound.AccountRoleContext
import com.diid.stayflow.authentication.application.port.outbound.AccountRoleContexts
import com.diid.stayflow.authentication.application.port.outbound.IdentityPermissions
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase

/** Names the hotel, agency and Staff roles behind an account through Property, Agency and Authorization use cases. */
class AccountRoleContextsAdapter(
    private val properties: ReadAccommodationContextUseCase,
    private val ownedHotels: ListOwnedAccommodationIdsUseCase,
    private val agencyMembers: ReadAgencyMemberContextUseCase,
    private val agencies: ReadAgencyDirectoryUseCase,
    private val permissions: IdentityPermissions,
) : AccountRoleContexts {
    override fun describe(account: Account): AccountRoleContext =
        when (account.subject.type) {
            SubjectType.OWNER -> owner(account.subject.id)
            SubjectType.STAFF -> staff(account.subject.id, account.subject.accommodationId)
            SubjectType.AGENCY -> agency(account.subject.id)
            SubjectType.ADMIN, SubjectType.GUEST -> AccountRoleContext()
        }

    private fun owner(ownerId: String): AccountRoleContext {
        // Which owned hotel names the tile is arbitrary but stable: the smallest id.
        val hotels = ownedHotels.execute(ownerId, null).sorted()
        val name = hotels.firstOrNull()?.let { properties.execute(it)?.name }
        return AccountRoleContext(hotelName = name, otherHotelCount = (hotels.size - 1).coerceAtLeast(0))
    }

    private fun staff(
        staffId: String,
        accommodationId: String?,
    ): AccountRoleContext =
        AccountRoleContext(
            hotelName = accommodationId?.let { properties.execute(it)?.name },
            staffRoleCodes = accommodationId?.let { permissions.read(staffId, it).roleCodes.sorted() }.orEmpty(),
        )

    private fun agency(accountId: String): AccountRoleContext {
        val organizationId = agencyMembers.execute(accountId)?.organizationId
        return AccountRoleContext(agencyName = organizationId?.let { agencies.execute(setOf(it))[it] })
    }
}
