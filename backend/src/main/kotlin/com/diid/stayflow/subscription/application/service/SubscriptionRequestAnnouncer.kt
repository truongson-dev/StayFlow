package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAdminContact
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderDirectory
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestMail
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestNotice
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestNotifications
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestRecipient
import com.diid.stayflow.subscription.domain.model.SubscriptionParty
import com.diid.stayflow.subscription.domain.model.SubscriptionRequest
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestAudience
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestEvent
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository

/** Tells the people [SubscriptionRequestAudience] names about one step of a request, inside the step's own transaction. */
class SubscriptionRequestAnnouncer(
    private val repository: SubscriptionRepository,
    private val directory: SubscriptionReminderDirectory,
    private val mail: SubscriptionRequestMail,
    private val notifications: SubscriptionRequestNotifications,
) {
    fun announce(
        event: SubscriptionRequestEvent,
        request: SubscriptionRequest,
        byAdmin: Boolean = false,
    ) {
        val notice =
            SubscriptionRequestNotice(
                event,
                repository.catalog().firstOrNull { it.code == request.planCode }?.name ?: request.planCode,
                request.months,
                directory.names(request.accommodationIds).sorted(),
                request.rejectReason,
            )
        if (event == SubscriptionRequestEvent.SUBMITTED) {
            notifications.submitted(request.id, request.agencyId, request.accommodationIds, notice)
        }
        val admins = if (event == SubscriptionRequestEvent.FORWARDED) directory.admins() else emptyList()
        if (event == SubscriptionRequestEvent.FORWARDED) {
            val agencyName =
                directory
                    .agencies(setOf(request.agencyId))
                    .firstOrNull()
                    ?.name
                    ?.takeIf { it.isNotBlank() } ?: request.agencyId
            notifications.forwarded(request.id, admins.map { it.id }.toSet(), agencyName, notice)
        }
        for (party in SubscriptionRequestAudience.of(event, byAdmin)) {
            for (contact in contacts(party, request, admins)) mail.announce(contact, notice)
        }
    }

    private fun contacts(
        party: SubscriptionParty,
        request: SubscriptionRequest,
        admins: List<SubscriptionAdminContact>,
    ): List<SubscriptionRequestRecipient> =
        when (party) {
            SubscriptionParty.OWNER -> {
                listOfNotNull(
                    directory.owner(request.ownerId),
                ).map { SubscriptionRequestRecipient(it.name, it.email, party) }
            }

            SubscriptionParty.AGENCY -> {
                directory
                    .agencies(
                        setOf(request.agencyId),
                    ).map { SubscriptionRequestRecipient(it.name, it.email, party) }
            }

            SubscriptionParty.ADMIN -> {
                admins.filter { it.email.isNotBlank() }.map { SubscriptionRequestRecipient(it.name, it.email, party) }
            }
        }
}
