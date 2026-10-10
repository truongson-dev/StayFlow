package com.diid.stayflow.authentication.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyLoginProfileUseCase
import com.diid.stayflow.agency.application.query.ReadAgencyIdentityContextQuery
import com.diid.stayflow.authentication.domain.model.AccountProfile
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountProfiles

/** Reads the Agency account profile through the Agency context; the password lives on the login identity. */
class AgencyAccountProfilesAdapter(
    private val read: ReadAgencyLoginProfileUseCase,
) : AccountProfiles {
    override fun find(
        subject: Subject,
        lock: Boolean,
    ): AccountProfile? {
        require(subject.type == SubjectType.AGENCY)
        return read.execute(ReadAgencyIdentityContextQuery(id = subject.id, lock = lock))?.let {
            AccountProfile(subject, it.email, it.active, it.name, it.phone)
        }
    }
}
