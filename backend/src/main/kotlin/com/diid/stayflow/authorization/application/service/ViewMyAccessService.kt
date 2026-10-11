package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ViewMyAccessUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.ViewMyAccessQuery
import com.diid.stayflow.authorization.application.result.MyAccessResult
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.EffectiveAccessPolicy

class ViewMyAccessService(
    private val work: AuthorizationUnitOfWork,
    private val guard: AuthorizationGuard,
    private val accesses: StaffAccessRepository,
    private val permissions: PermissionRepository,
    private val policy: EffectiveAccessPolicy,
) : ViewMyAccessUseCase {
    override fun execute(query: ViewMyAccessQuery) =
        work.execute {
            guard.requirePropertyMember(query.actor, query.accommodationId)
            val catalog = permissions.findAll()
            val entitlements = guard.propertyEntitlements(query.accommodationId)
            val subscriptionState = entitlements.lock?.code ?: "USABLE"
            if (query.actor.type ==
                AuthorizationActorType.OWNER
            ) {
                MyAccessResult(
                    "OWNER",
                    query.actor.id,
                    query.accommodationId,
                    null,
                    emptySet(),
                    policy.owner(catalog).intersect(entitlements.permissionCodes.orEmpty()),
                    emptySet(),
                    subscriptionState = subscriptionState,
                )
            } else {
                val access = accesses.find(query.actor.id, query.accommodationId) ?: throw AuthorizationFailure("STAFF_ACCESS_MISSING")
                val snapshot = policy.staff(access.snapshot, catalog)
                val effectivePermissions = snapshot.permissionCodes.intersect(entitlements.permissionCodes.orEmpty())
                MyAccessResult(
                    "STAFF",
                    query.actor.id,
                    query.accommodationId,
                    access.revision,
                    snapshot.roleCodes,
                    effectivePermissions,
                    snapshot.delegatablePermissionCodes.intersect(effectivePermissions),
                    if ("manager" in snapshot.roleCodes) {
                        emptySet()
                    } else {
                        catalog.filter { it.requiresWorkShift && it.code in effectivePermissions }.map { it.code }.toSet()
                    },
                    subscriptionState,
                )
            }
        }
}
