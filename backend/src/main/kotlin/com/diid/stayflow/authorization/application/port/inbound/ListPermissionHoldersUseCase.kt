package com.diid.stayflow.authorization.application.port.inbound

/**
 * Internal: staff ids effectively holding [permissionCode] in [accommodationId]: granted and included in the property's
 * usable plan, so a feature outside the plan has no holders. Says nothing about whether the staff profile is active.
 */
fun interface ListPermissionHoldersUseCase {
    fun execute(
        accommodationId: String,
        permissionCode: String,
    ): Set<String>
}
