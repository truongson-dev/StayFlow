package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.ReadStaffAccessQuery
import com.diid.stayflow.authorization.application.result.StaffAccessResult
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.EffectiveAccessPolicy

class ReadStaffAccessService(
    private val work: AuthorizationUnitOfWork,
    private val accesses: StaffAccessRepository,
    private val permissions: PermissionRepository,
    private val policy: EffectiveAccessPolicy,
) : ReadStaffAccessUseCase {
    override fun execute(query: ReadStaffAccessQuery): StaffAccessResult? =
        work.execute transaction@{
            val access = accesses.find(query.staffId, query.accommodationId) ?: return@transaction null
            access.toResult(policy.staff(access.snapshot, permissions.findAll()))
        }
}

internal fun StaffAccess.toResult(projection: AccessSnapshot = snapshot) =
    StaffAccessResult(
        staffId,
        accommodationId,
        revision,
        projection.roleCodes,
        projection.permissionCodes,
        projection.delegatablePermissionCodes,
    )
