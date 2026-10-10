package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery
import com.diid.stayflow.staff.domain.exception.invalid
import com.diid.stayflow.staff.domain.model.StaffProfile
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository

class ReadStaffIdentityContextService(
    private val work: StaffUnitOfWork,
    private val profiles: StaffProfileRepository,
) : ReadStaffIdentityContextUseCase {
    override fun execute(input: ReadStaffIdentityContextQuery) =
        context {
            work.execute {
                if ((input.staffId == null) == (input.email == null)) invalid("Specify either staff ID or email")
                val profile =
                    if (input.staffId != null) {
                        val scope = input.accommodationId ?: invalid("Staff ID lookup requires accommodation scope")
                        if (input.lock) profiles.find(scope, input.staffId, true) else profiles.findSnapshot(scope, input.staffId)
                    } else {
                        profiles
                            .findByEmail(StaffProfile.normalizeEmail(requireNotNull(input.email)), input.lock)
                            ?.takeIf { input.accommodationId == null || it.accommodationId == input.accommodationId }
                    }
                profile?.identityResult()
            }
        }
}
