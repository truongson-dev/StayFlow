package com.diid.stayflow.authorization.domain.port.outbound

import com.diid.stayflow.authorization.domain.model.StaffAccess

/** Staff of [accommodationId] explicitly granted [permissionCode]. */
fun interface PermissionHolderRepository {
    fun find(
        accommodationId: String,
        permissionCode: String,
    ): List<StaffAccess>
}
