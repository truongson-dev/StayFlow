package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyPermissions
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyReadScope
import com.diid.stayflow.notification.domain.model.AgencyNotificationScope
import com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase

/** Support's public API uses these existing platform catalog codes; Agency-owned tickets need neither grant. */
class PropertyNotificationAgencyReadScopeAdapter(
    private val properties: ListOwnedAccommodationIdsUseCase,
    private val permissions: NotificationAgencyPermissions,
    private val members: ReadAgencyMemberContextUseCase,
    private val trials: com.diid.stayflow.support.application.port.inbound.ReadVisibleTrialIdsUseCase,
    private val requests: com.diid.stayflow.subscription.application.port.inbound.ReadSubscriptionRequestIdsUseCase,
) : NotificationAgencyReadScope {
    override fun read(agencyId: String): AgencyNotificationScope {
        val member =
            members.execute(agencyId)?.takeIf { it.active }
                ?: return AgencyNotificationScope(agencyId, emptySet(), emptySet(), null)
        val hotels =
            if (permissions.allows(agencyId, "admin.ticket.read")) {
                val owned = properties.execute(null, member.organizationId)
                if (member.administrator) owned else owned.intersect(member.accommodationIds)
            } else {
                emptySet()
            }
        val trialIds = if (permissions.allows(agencyId, "admin.trial.read")) trials.execute() else emptySet()
        val requestIds =
            if (permissions.allows(agencyId, "admin.subscription.request") && permissions.allows(agencyId, "admin.client.read")) {
                val owned = properties.execute(null, member.organizationId)
                requests.execute(member.organizationId, if (member.administrator) owned else owned.intersect(member.accommodationIds))
            } else {
                emptySet()
            }
        return AgencyNotificationScope(agencyId, hotels, trialIds, member.membershipId, requestIds)
    }
}
