package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.ChangeTrialRequestStatusCommand
import com.diid.stayflow.support.application.port.inbound.ChangeTrialRequestStatusUseCase
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.port.outbound.TrialRequestMail
import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.model.TrialRequestCancelReason
import com.diid.stayflow.support.domain.model.TrialRequestStatus
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository
import java.time.Clock

/**
 * Completing tells the visitor every step is done. Cancelling needs a reason; the visitor hears about it in words
 * matching the reason, except for an invalid or spam request, which mails nobody. The cancel note stays internal.
 */
class ChangeTrialRequestStatusService(
    private val work: SupportUnitOfWork,
    private val access: TrialRequestAccess,
    private val requests: TrialRequestRepository,
    private val results: TrialRequestResults,
    private val agencies: SupportAgencies,
    private val mail: TrialRequestMail,
    private val clock: Clock,
) : ChangeTrialRequestStatusUseCase {
    override fun execute(input: ChangeTrialRequestStatusCommand) =
        work.execute {
            val actor = access.actor(SupportCapability.TRIAL_STATUS)
            val request = access.request(input.id)
            access.handler(actor, request)
            val updated =
                when (input.status) {
                    "COMPLETED" -> {
                        if (input.cancelReason != null || input.cancelNote != null) {
                            invalid("Only cancelling takes a cancel reason", params = mapOf("field" to "cancelReason"))
                        }
                        request.complete(clock.instant())
                    }

                    "CANCELLED" -> {
                        request.cancel(reason(input.cancelReason), input.cancelNote, clock.instant())
                    }

                    else -> {
                        invalid("Status must be COMPLETED or CANCELLED")
                    }
                }
            val saved = requests.save(updated)
            if (saved.cancelReason?.mailsVisitor == true) mail.cancelled(saved)
            // Only a claimed request completes, so it names its Agency; an Agency closed since then has nobody to name.
            if (saved.status == TrialRequestStatus.COMPLETED) {
                saved.claimedByAgencyId
                    ?.let { agencies.contacts(setOf(it)).singleOrNull() }
                    ?.let { mail.completed(saved, it) }
            }
            results.of(actor, saved)
        }

    private fun reason(value: String?) =
        TrialRequestCancelReason.entries.firstOrNull { it.name == value }
            ?: invalid(
                "Cancel reason must be one of ${TrialRequestCancelReason.entries}",
                params = mapOf("field" to "cancelReason"),
            )
}
