package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AuthorizationPersistenceMapper
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessBatchRepository
import jakarta.persistence.EntityManager

class JpaStaffAccessBatchRepository(
    private val em: EntityManager,
    private val mapper: AuthorizationPersistenceMapper,
) : StaffAccessBatchRepository {
    override fun find(
        accommodationId: String,
        staffIds: Set<String>,
    ) = if (staffIds.isEmpty()) {
        emptyList()
    } else {
        em
            .createNativeQuery(
                SNAPSHOT_QUERY,
            ).setParameter("scope", accommodationId)
            .setParameter("staff", staffIds)
            .resultList
            .map {
                mapper.accessProjection(it as Array<*>)
            }
    }

    companion object {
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
            where a.staff_id in (:staff) and a.accommodation_id=:scope
            """.trimIndent()
    }
}
