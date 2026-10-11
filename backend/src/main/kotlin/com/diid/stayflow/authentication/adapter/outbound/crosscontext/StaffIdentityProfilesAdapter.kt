package com.diid.stayflow.authentication.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.outbound.StaffIdentityProfile
import com.diid.stayflow.authentication.application.port.outbound.StaffIdentityProfiles
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery
import com.diid.stayflow.staff.application.result.StaffContextException

class StaffIdentityProfilesAdapter(
    private val profiles: ReadStaffIdentityContextUseCase,
) : StaffIdentityProfiles {
    override fun find(
        accommodationId: String?,
        staffId: String?,
        email: String?,
        lock: Boolean,
    ): StaffIdentityProfile? =
        try {
            profiles.execute(ReadStaffIdentityContextQuery(accommodationId, staffId, email, lock))?.let {
                StaffIdentityProfile(it.id, it.accommodationId, it.email, it.name, it.active, it.phone)
            }
        } catch (failure: StaffContextException) {
            throw IdentityAuthenticationException(
                if (failure.kind ==
                    "UNAVAILABLE"
                ) {
                    "AUTHENTICATION_UNAVAILABLE"
                } else {
                    "AUTHENTICATION_FAILED"
                },
            )
        }
}
