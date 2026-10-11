package com.diid.stayflow.authorization.domain.model

import java.util.Collections

class AccessSnapshot(
    roleCodes: Set<String>,
    permissionCodes: Set<String>,
    delegatablePermissionCodes: Set<String>,
) {
    val roleCodes: Set<String> = Collections.unmodifiableSet(LinkedHashSet(roleCodes))
    val permissionCodes: Set<String> = Collections.unmodifiableSet(LinkedHashSet(permissionCodes))
    val delegatablePermissionCodes: Set<String> = Collections.unmodifiableSet(LinkedHashSet(delegatablePermissionCodes))

    override fun equals(other: Any?): Boolean =
        other is AccessSnapshot && roleCodes == other.roleCodes &&
            permissionCodes == other.permissionCodes && delegatablePermissionCodes == other.delegatablePermissionCodes

    override fun hashCode(): Int = listOf(roleCodes, permissionCodes, delegatablePermissionCodes).hashCode()

    override fun toString(): String =
        "AccessSnapshot(roleCodes=$roleCodes, permissionCodes=$permissionCodes, delegatablePermissionCodes=$delegatablePermissionCodes)"
}
