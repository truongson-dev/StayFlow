package com.diid.stayflow.staff.domain.port.outbound

import com.diid.stayflow.staff.domain.model.StaffProfile

interface StaffProfileRepository {
    fun find(
        scope: String,
        id: String,
        lock: Boolean = false,
    ): StaffProfile?

    fun findSnapshot(
        scope: String,
        id: String,
    ): StaffProfile? = find(scope, id)

    fun findByEmail(
        email: String,
        lock: Boolean = false,
    ): StaffProfile?

    fun list(
        scope: String,
        name: String?,
        email: String?,
        active: Boolean?,
        offset: Int,
        limit: Int,
    ): List<StaffProfile>

    fun save(profile: StaffProfile): StaffProfile
}
