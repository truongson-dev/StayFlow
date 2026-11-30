package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.ReleaseTrialRequestCommand
import com.diid.stayflow.support.application.port.inbound.ReleaseTrialRequestUseCase
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.port.outbound.TrialAgencyAssignments
import com.diid.stayflow.support.application.port.outbound.TrialRequestMail
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository
import java.time.Clock

/**
 * Admin-only escape hatch that returns a claimed request to the open pool; every active Agency hears it is open again in the
 * Console, every Agency but the one that held it also by mail, and the visitor is told another Agency will take it.
 */
class ReleaseTrialRequestService(
    private val work: SupportUnitOfWork,
    private val access: TrialRequestAccess,
    private val requests: TrialRequestRepository,
    private val results: TrialRequestResults,
    private val agencies: SupportAgencies,
    private val notices: SupportAgencyNotices,
    private val clock: Clock,
    private val assignments: TrialAgencyAssignments,
    private val mail: TrialRequestMail,
) : ReleaseTrialRequestUseCase {
    override fun execute(input: ReleaseTrialRequestCommand) =
        work.execute {
            val actor = access.actor(SupportCapability.TRIAL_STATUS)
            access.admin(actor)
            val request = access.request(input.id)
            val released = requests.save(request.release(clock.instant()))
            assignments.released(request.id)
            val open = agencies.contacts(null)
            notices.trialReleased(released, open.map { it.id }.toSet())
            // The Agency that let go of it is not told again that it is open; it is the one that dropped it.
            mail.announced(released, open.filter { it.id != request.claimedByAgencyId })
            mail.released(released)
            results.of(actor, released)
        }
}
