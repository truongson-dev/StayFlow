package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.outbound.SupportActor
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.result.TrialRequestResult
import com.diid.stayflow.support.application.service.mapper.toResult
import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.service.TrialRequestPolicy

/** Shapes results for a platform caller: names the holding Agency and hides customer contact and the cancel reason where the policy says so. */
class TrialRequestResults(
    private val agencies: SupportAgencies,
    private val policy: TrialRequestPolicy,
) {
    fun of(
        actor: SupportActor,
        requests: List<TrialRequest>,
    ): List<TrialRequestResult> {
        val names = agencies.names(requests.mapNotNull { it.claimedByAgencyId }.toSet())
        return requests.map {
            it
                .toResult(
                    it.claimedByAgencyId?.let(names::get),
                    policy.contactVisible(actor.scopeSender, it) &&
                        (actor.agencyTrialRequestIds == null || it.id in actor.agencyTrialRequestIds),
                    policy.cancelReasonVisible(actor.scopeSender, it) &&
                        (actor.agencyTrialRequestIds == null || it.id in actor.agencyTrialRequestIds),
                ).copy(
                    canHandle =
                        actor.sender.type == com.diid.stayflow.support.domain.model.TicketSenderType.ADMIN ||
                            (
                                it.claimedByAgencyId == actor.agencyOrganizationId && actor.agencyOrganizationId != null &&
                                    (actor.agencyTrialRequestIds == null || it.id in actor.agencyTrialRequestIds)
                            ),
                )
        }
    }

    fun of(
        actor: SupportActor,
        request: TrialRequest,
    ) = of(actor, listOf(request)).single()

    /** Display name of the Agency holding the request, falling back to its id. */
    fun holder(request: TrialRequest): String? = request.claimedByAgencyId?.let { agencies.names(setOf(it))[it] ?: it }
}
