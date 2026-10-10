package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.ClaimTrialRequestCommand
import com.diid.stayflow.support.application.port.inbound.ClaimTrialRequestUseCase
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.port.outbound.TrialAgencyAssignments
import com.diid.stayflow.support.application.port.outbound.TrialRequestMail
import com.diid.stayflow.support.domain.exception.conflict
import com.diid.stayflow.support.domain.model.TrialRequestStatus
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository
import java.time.Clock

/**
 * First claim wins: the row lock in [TrialRequestAccess.request] serializes racing Agencies and the loser fails on the domain state.
 * The visitor then learns which Agency will call; a request released by Admin and claimed again tells the visitor the new Agency.
 */
class ClaimTrialRequestService(
    private val work: SupportUnitOfWork,
    private val access: TrialRequestAccess,
    private val requests: TrialRequestRepository,
    private val results: TrialRequestResults,
    private val clock: Clock,
    private val agencies: SupportAgencies,
    private val mail: TrialRequestMail,
    private val assignments: TrialAgencyAssignments,
) : ClaimTrialRequestUseCase {
    override fun execute(input: ClaimTrialRequestCommand) =
        work.execute {
            val actor = access.actor(SupportCapability.TRIAL_CLAIM)
            access.claimant(actor)
            assignments.lockClaimant(actor.sender.id, requireNotNull(actor.agencyOrganizationId))
            val request = access.request(input.id)
            // The domain rejects any non-open state; naming the holder here tells the loser who was first.
            if (request.status == TrialRequestStatus.CLAIMED) {
                val holder = results.holder(request)
                conflict(
                    "Trial request is already claimed by $holder",
                    "SUPPORT_TRIAL_ALREADY_CLAIMED",
                    listOfNotNull(holder?.let { "holder" to it }).toMap(),
                )
            }
            val claimed = requests.save(request.claim(requireNotNull(actor.agencyOrganizationId), clock.instant()))
            assignments.claimed(claimed.id, actor.sender.id, requireNotNull(actor.agencyOrganizationId))
            // The claimant is signed in, so its account is active; a missing contact only means there is nobody to name.
            agencies.contacts(setOf(requireNotNull(actor.agencyOrganizationId))).singleOrNull()?.let { mail.claimed(claimed, it) }
            results.of(actor.copy(agencyTrialRequestIds = actor.agencyTrialRequestIds?.plus(claimed.id)), claimed)
        }
}
