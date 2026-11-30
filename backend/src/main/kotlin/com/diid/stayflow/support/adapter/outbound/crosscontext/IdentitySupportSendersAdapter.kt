package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.support.application.port.outbound.SupportSenderContact
import com.diid.stayflow.support.application.port.outbound.SupportSenderRef
import com.diid.stayflow.support.application.port.outbound.SupportSenders
import com.diid.stayflow.support.domain.model.TicketSenderType

/** Called only for tickets/messages already authorized by Support. Unknown profiles stay absent. */
class IdentitySupportSendersAdapter(
    private val contexts: ReadActorContextUseCase,
) : SupportSenders {
    override fun contacts(senders: Set<SupportSenderRef>): Map<SupportSenderRef, SupportSenderContact> {
        val personProfiles =
            senders.mapNotNull { ref ->
                val scope = ref.accommodationId.takeIf { ref.sender.type == TicketSenderType.STAFF }
                // Never resolve a Staff sender without its tenant scope.
                if (ref.sender.type == TicketSenderType.STAFF && scope == null) return@mapNotNull null
                contexts.execute(ReadActorContextQuery(ref.sender.type.name, ref.sender.id, scope))?.let {
                    ref to
                        SupportSenderContact(
                            it.name?.takeIf(String::isNotBlank),
                            it.email.takeIf(String::isNotBlank),
                            it.phone?.takeIf(String::isNotBlank),
                        )
                }
            }
        return personProfiles.toMap()
    }
}
