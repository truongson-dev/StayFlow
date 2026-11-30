package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ListPermissionHoldersUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.result.StaffAccessContextException
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.port.outbound.PermissionHolderRepository
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.service.EffectiveAccessPolicy

class ListPermissionHoldersService(
    private val work: AuthorizationUnitOfWork,
    private val holders: PermissionHolderRepository,
    private val permissions: PermissionRepository,
    private val policy: EffectiveAccessPolicy,
    private val guard: AuthorizationGuard,
) : ListPermissionHoldersUseCase {
    override fun execute(
        accommodationId: String,
        permissionCode: String,
    ) = try {
        work.execute holders@{
            // Effective access is grants within the plan, the same intersection every guarded action applies.
            if (guard.effectivePermissions(accommodationId, setOf(permissionCode)).isEmpty()) return@holders emptySet()
            val catalog = permissions.findAll()
            // A stored grant of a retired or no longer assignable permission is not effective.
            holders
                .find(accommodationId, permissionCode)
                .filter {
                    permissionCode in policy.staff(it.snapshot, catalog).permissionCodes
                }.map { it.staffId }
                .toSet()
        }
    } catch (failure: AuthorizationFailure) {
        throw StaffAccessContextException(failure.code, failure.kind.name)
    }
}
