package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfile
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery
import com.diid.stayflow.staff.application.result.StaffContextException

class CommunicationProfilesAdapter(
    private val profiles: ReadStaffIdentityContextUseCase,
    private val actors: ReadActorContextUseCase,
) : CommunicationProfiles {
    override fun readOwner(ownerId: String): CommunicationProfile? =
        actors.execute(ReadActorContextQuery("OWNER", ownerId, null))?.let {
            CommunicationProfile(it.name ?: "Owner", it.active)
        }

    override fun read(
        accommodationId: String,
        staffId: String,
    ): CommunicationProfile? =
        try {
            profiles.execute(ReadStaffIdentityContextQuery(accommodationId, staffId))?.let {
                CommunicationProfile(it.name, it.active)
            }
        } catch (failure: StaffContextException) {
            val kind = runCatching { CommunicationFailureKind.valueOf(failure.kind) }.getOrDefault(CommunicationFailureKind.UNAVAILABLE)
            throw CommunicationFailure("COMMUNICATION_STAFF_${kind.name}", kind, "Staff context is unavailable")
        }
}
