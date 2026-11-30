package com.diid.stayflow.authorization.domain.service

import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.Permission

class EffectiveAccessPolicy {
    fun staff(
        snapshot: AccessSnapshot,
        catalog: Collection<Permission>,
    ): AccessSnapshot {
        val eligible = catalog.filter { it.active && it.staffAssignable }.map { it.code }.toSet()
        return AccessSnapshot(
            roleCodes = snapshot.roleCodes,
            permissionCodes = if ("manager" in snapshot.roleCodes) owner(catalog) else snapshot.permissionCodes.intersect(eligible),
            delegatablePermissionCodes = snapshot.delegatablePermissionCodes.intersect(eligible),
        )
    }

    fun owner(catalog: Collection<Permission>): Set<String> = catalog.filter { it.active }.map { it.code }.toSet()
}
