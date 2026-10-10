package com.diid.stayflow.agency.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.outbound.AgencyInbox
import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.exception.AgencyFailureKind
import com.diid.stayflow.notification.application.command.EnqueueAgencyNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase
import com.diid.stayflow.notification.application.result.NotificationOperationException

class NotificationAgencyInboxAdapter(
    private val enqueue: EnqueueAgencyNotificationUseCase,
) : AgencyInbox {
    override fun clientsTransferred(
        agencyId: String,
        eventId: String,
        fromName: String,
        count: Long,
    ) = try {
        enqueue.execute(
            EnqueueAgencyNotificationCommand(
                setOf(agencyId),
                eventId,
                KIND,
                "You received $count hotels from $fromName",
                "",
                null,
                permission = CLIENT_READ,
                params = mapOf("count" to count, "fromAgencyName" to fromName),
            ),
        )
    } catch (failure: NotificationOperationException) {
        throw AgencyFailure(
            failure.code,
            AgencyFailureKind.entries.find { it.name == failure.kind.name } ?: AgencyFailureKind.CONFLICT,
            failure.message ?: failure.code,
        )
    }

    private companion object {
        const val KIND = "AGENCY_CLIENTS_TRANSFERRED"
        const val CLIENT_READ = "admin.client.read"
    }
}
