package com.diid.stayflow.subscription.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase
import com.diid.stayflow.agency.application.query.ReadAgencyContactsQuery
import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAdminContact
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderAudience
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderContact
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderDirectory
import com.diid.stayflow.subscription.domain.model.SubscriptionReminderProperty
import java.time.ZoneId

class DirectorySubscriptionReminderAdapter(
    private val properties: ReadAccommodationContextUseCase,
    private val accounts: ReadActorContextUseCase,
    private val agencies: ReadAgencyContactsUseCase,
    private val admins: ListActiveAdminContactsUseCase,
) : SubscriptionReminderDirectory {
    override fun names(accommodationIds: Set<String>) =
        accommodationIds.mapNotNull { id -> properties.execute(id)?.takeIf { it.deletedAt == null }?.name }

    override fun admins() =
        admins
            .execute()
            .map { SubscriptionAdminContact(it.id, it.name, it.email) }

    override fun properties(accommodationIds: Set<String>) =
        accommodationIds.mapNotNull { id ->
            properties
                .execute(id)
                ?.takeIf { it.deletedAt == null }
                ?.let { property ->
                    // Every hotel is managed by an Agency; one without is a broken invariant and fails this reminder.
                    val agencyId = checkNotNull(property.agencyId) { "Accommodation ${property.id} has no managing Agency" }
                    SubscriptionReminderProperty(property.id, property.name, ZoneId.of(property.timeZone), agencyId)
                }
        }

    override fun owner(ownerId: String) =
        accounts
            .execute(ReadActorContextQuery("OWNER", ownerId, null))
            ?.takeIf { it.active && it.email.isNotBlank() }
            ?.let { SubscriptionReminderContact(it.id, it.name, it.email, SubscriptionReminderAudience.OWNER) }

    override fun agencies(agencyIds: Set<String>) =
        if (agencyIds.isEmpty()) {
            emptyList()
        } else {
            agencies
                .execute(ReadAgencyContactsQuery(agencyIds))
                .filter { it.email.isNotBlank() }
                .map { SubscriptionReminderContact(it.id, it.name, it.email, SubscriptionReminderAudience.AGENCY) }
        }
}
