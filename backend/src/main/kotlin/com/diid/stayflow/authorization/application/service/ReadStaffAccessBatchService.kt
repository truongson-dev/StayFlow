package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessBatchUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.result.StaffAccessContextException
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessBatchRepository
import com.diid.stayflow.authorization.domain.service.EffectiveAccessPolicy

class ReadStaffAccessBatchService(
    private val work: AuthorizationUnitOfWork,
    private val accesses: StaffAccessBatchRepository,
    private val permissions: PermissionRepository,
    private val policy: EffectiveAccessPolicy,
) : ReadStaffAccessBatchUseCase {
    override fun execute(
        accommodationId: String,
        staffIds: Set<String>,
    ) = try {
        work.execute {
            val catalog = permissions.findAll()
            accesses.find(accommodationId, staffIds).map { it.toResult(policy.staff(it.snapshot, catalog)) }
        }
    } catch (failure: AuthorizationFailure) {
        throw StaffAccessContextException(failure.code, failure.kind.name)
    }
}
