package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AuthorizationPersistenceMapper
import com.diid.stayflow.authorization.domain.port.outbound.PermissionHolderRepository
import jakarta.persistence.EntityManager

class JpaPermissionHolderRepository(
    private val em: EntityManager,
    private val mapper: AuthorizationPersistenceMapper,
) : PermissionHolderRepository {
    override fun find(
        accommodationId: String,
        permissionCode: String,
    ) = em
        .createNativeQuery(
            HOLDER_QUERY,
        ).setParameter("scope", accommodationId)
        .setParameter("permission", permissionCode)
        .resultList
        .map {
            mapper.accessProjection(it as Array<*>)
        }

    companion object {
        val HOLDER_QUERY =
            JpaStaffAccessBatchRepository.SNAPSHOT_QUERY.replace(
                "where a.staff_id in (:staff) and a.accommodation_id=:scope",
                """
                where a.accommodation_id=:scope and exists (select 1 from authorization_staff_permissions h
                    where h.staff_id=a.staff_id and h.accommodation_id=a.accommodation_id and h.permission_code=:permission)
                """.trimIndent(),
            )
    }
}
