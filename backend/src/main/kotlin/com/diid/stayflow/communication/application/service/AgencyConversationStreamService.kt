package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.inbound.SubscribeAgencyConversationUseCase
import com.diid.stayflow.communication.application.port.outbound.AgencyConversationAccess
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSink
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSubscribers
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.result.CommunicationStreamEvent

/** Namespaces organization streams apart from accommodation channels in the shared transport registry. */
internal fun agencyStreamKey(organizationId: String) = "agency:$organizationId"

class AgencyConversationStreamService(
    private val identity: CommunicationIdentity,
    private val access: AgencyConversationAccess,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val subscribers: CommunicationStreamSubscribers,
) : SubscribeAgencyConversationUseCase {
    override fun execute(
        token: String,
        sink: CommunicationStreamSink,
    ) {
        fun authorize() = boundary.execute { work.execute { access.readFor(identity.authenticate(token)) } }
        try {
            val member = authorize()
            val key = agencyStreamKey(member.organizationId)
            subscribers.register(
                key,
                key,
                object : CommunicationStreamSink by sink {
                    override fun send(event: CommunicationStreamEvent) {
                        val current = authorize()
                        check(current.organizationId == member.organizationId && current.membershipId == member.membershipId) {
                            "Agency stream membership changed"
                        }
                        sink.send(event)
                    }
                },
            )
        } catch (failure: Exception) {
            runCatching { sink.close() }
            throw failure
        }
    }
}
