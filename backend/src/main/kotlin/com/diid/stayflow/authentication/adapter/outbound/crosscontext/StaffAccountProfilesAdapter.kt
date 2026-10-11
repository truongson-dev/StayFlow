package com.diid.stayflow.authentication.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.outbound.StaffIdentityProfiles
import com.diid.stayflow.authentication.domain.model.AccountProfile
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountProfiles

/** Reads the Staff profile through the Staff context adapter without importing Staff storage. */
class StaffAccountProfilesAdapter(
    private val profiles: StaffIdentityProfiles,
) : AccountProfiles {
    override fun find(
        subject: Subject,
        lock: Boolean,
    ): AccountProfile? {
        require(subject.type == SubjectType.STAFF)
        val profile = subject.accommodationId?.let { profiles.find(it, staffId = subject.id, lock = lock) } ?: return null
        return AccountProfile(subject, profile.email, profile.active, profile.name, profile.phone)
    }
}
