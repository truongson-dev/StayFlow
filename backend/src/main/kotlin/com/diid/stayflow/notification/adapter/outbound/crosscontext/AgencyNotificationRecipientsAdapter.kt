package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.ListAgencyMemberContextsUseCase
import com.diid.stayflow.notification.application.port.outbound.AgencyNotificationRecipient
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyRecipients

class AgencyNotificationRecipientsAdapter(
    private val members: ListAgencyMemberContextsUseCase,
) : NotificationAgencyRecipients {
    override fun resolve(organizationIds: Set<String>) =
        members.execute(organizationIds).map { (accountId, member) ->
            AgencyNotificationRecipient(accountId, member.membershipId, if (member.administrator) null else member.accommodationIds)
        }
}
