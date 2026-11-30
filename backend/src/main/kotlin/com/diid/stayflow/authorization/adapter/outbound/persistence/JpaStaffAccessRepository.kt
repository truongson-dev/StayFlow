package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffDelegationJpaEntity
import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffPermissionJpaEntity
import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffRoleJpaEntity
import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AuthorizationPersistenceMapper
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaStaffAccessRepository(
    private val rows: SpringDataStaffAccessRepository,
    private val roles: SpringDataStaffRoleRepository,
    private val permissions: SpringDataStaffPermissionRepository,
    private val delegations: SpringDataStaffDelegationRepository,
    private val mapper: AuthorizationPersistenceMapper,
    private val entityManager: EntityManager,
) : StaffAccessRepository {
    override fun find(
        staffId: String,
        accommodationId: String,
        lock: Boolean,
    ): StaffAccess? {
        if (lock) {
            val row = rows.findLocked(staffId, accommodationId) ?: return null
            entityManager.refresh(row, LockModeType.PESSIMISTIC_WRITE)
        }
        val row =
            entityManager
                .createNativeQuery(SNAPSHOT_QUERY)
                .setParameter("staff", staffId)
                .setParameter("scope", accommodationId)
                .resultList
                .singleOrNull() ?: return null
        return mapper.accessProjection(row as Array<*>)
    }

    override fun create(access: StaffAccess) {
        val inserted =
            entityManager
                .createNativeQuery(
                    "insert into authorization_staff_access(staff_id, accommodation_id, revision, " +
                        "created_at, updated_at) values (:staff, :scope, 0, :created, :updated) on conflict " +
                        "(staff_id) do nothing",
                ).setParameter("staff", access.staffId)
                .setParameter("scope", access.accommodationId)
                .setParameter("created", access.createdAt)
                .setParameter("updated", access.updatedAt)
                .executeUpdate()
        if (inserted != 1) throw AuthorizationFailure("STAFF_ACCESS_ALREADY_EXISTS", AuthorizationFailureKind.CONFLICT)
        save(access, 0)
    }

    override fun save(
        access: StaffAccess,
        expectedRevision: Long,
    ) {
        val updated =
            entityManager
                .createNativeQuery(
                    "update authorization_staff_access set revision = :revision, updated_at = :now where " +
                        "staff_id = :staff and accommodation_id = :scope and revision = :expected",
                ).setParameter(
                    "revision",
                    access.revision,
                ).setParameter(
                    "now",
                    access.updatedAt,
                ).setParameter(
                    "staff",
                    access.staffId,
                ).setParameter("scope", access.accommodationId)
                .setParameter("expected", expectedRevision)
                .executeUpdate()
        if (updated != 1) throw AuthorizationFailure("STAFF_ACCESS_REVISION_CONFLICT", AuthorizationFailureKind.CONFLICT)
        val currentRoles = roles.findAllByStaffIdAndAccommodationId(access.staffId, access.accommodationId)
        val currentPermissions = permissions.findAllByStaffIdAndAccommodationId(access.staffId, access.accommodationId)
        val currentDelegations = delegations.findAllByStaffIdAndAccommodationId(access.staffId, access.accommodationId)
        roles.deleteAll(currentRoles.filter { it.roleCode !in access.snapshot.roleCodes })
        permissions.deleteAll(currentPermissions.filter { it.permissionCode !in access.snapshot.permissionCodes })
        delegations.deleteAll(currentDelegations.filter { it.permissionCode !in access.snapshot.delegatablePermissionCodes })
        roles.saveAll(
            (
                access.snapshot.roleCodes -
                    currentRoles
                        .map {
                            it.roleCode
                        }.toSet()
            ).map { StaffRoleJpaEntity(access.staffId, it, access.accommodationId) },
        )
        permissions.saveAll(
            (
                access.snapshot.permissionCodes -
                    currentPermissions
                        .map {
                            it.permissionCode
                        }.toSet()
            ).map { StaffPermissionJpaEntity(access.staffId, it, access.accommodationId) },
        )
        delegations.saveAll(
            (
                access.snapshot.delegatablePermissionCodes -
                    currentDelegations
                        .map {
                            it.permissionCode
                        }.toSet()
            ).map { StaffDelegationJpaEntity(access.staffId, it, access.accommodationId) },
        )
        entityManager.flush()
        rows.findByStaffIdAndAccommodationId(access.staffId, access.accommodationId)?.let(entityManager::refresh)
    }

    private companion object {
        val SNAPSHOT_QUERY =
            """
            select a.staff_id, a.accommodation_id, a.revision, a.created_at, a.updated_at,
                   cast(jsonb_build_object(
                       'role_codes', coalesce((select jsonb_agg(r.role_code order by r.role_code)
                           from authorization_staff_roles r where r.staff_id=a.staff_id and r.accommodation_id=a.accommodation_id), cast('[]' as jsonb)),
                       'permission_codes', coalesce((select jsonb_agg(p.permission_code order by p.permission_code)
                           from authorization_staff_permissions p where p.staff_id=a.staff_id and p.accommodation_id=a.accommodation_id), cast('[]' as jsonb)),
                       'delegatable_permission_codes', coalesce((select jsonb_agg(d.permission_code order by d.permission_code)
                           from authorization_staff_delegations d where d.staff_id=a.staff_id and d.accommodation_id=a.accommodation_id), cast('[]' as jsonb))
                   ) as text)
            from authorization_staff_access a
            where a.staff_id=:staff and a.accommodation_id=:scope
            """.trimIndent()
    }
}
