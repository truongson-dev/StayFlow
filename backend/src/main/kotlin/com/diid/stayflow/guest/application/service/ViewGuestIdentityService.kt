package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.inbound.ReadGuestIdentityUseCase
import com.diid.stayflow.guest.application.port.inbound.ViewGuestIdentityUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.query.GuestIdentityQuery
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.IdentityResult
import java.time.Clock

/** One audit per explicit staff HTTP view, including the authorized deleted-data outcome. */
class ViewGuestIdentityService(
    private val read: ReadGuestIdentityUseCase,
    private val work: GuestUnitOfWork,
    private val audit: GuestAuditTrail,
    private val clock: Clock,
) : ViewGuestIdentityUseCase {
    override fun execute(query: GuestIdentityQuery): IdentityResult {
        val result =
            try {
                read.execute(query)
            } catch (failure: GuestOperationException) {
                if (failure.code == "GUEST_IDENTITY_PURGED") record(query)
                throw failure
            }
        record(query)
        return result
    }

    private fun record(query: GuestIdentityQuery) =
        work.execute {
            audit.record(query.accommodationId, "identity_viewed", "guest_identity", query.identityId, clock.instant())
        }
}
