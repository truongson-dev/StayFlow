package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.domain.model.OwnerContact
import com.diid.stayflow.authentication.domain.port.outbound.OwnerContactDirectory
import jakarta.persistence.EntityManager
import jakarta.persistence.Tuple

class JpaOwnerContactDirectory(
    private val em: EntityManager,
) : OwnerContactDirectory {
    override fun contacts(ids: Set<String>): List<OwnerContact> {
        if (ids.isEmpty()) return emptyList()
        return em
            .createQuery(
                "select a.id as id, a.name as name, a.email as email, a.phone as phone, a.active as active " +
                    "from OwnerAccountJpaEntity a where a.id in :ids",
                Tuple::class.java,
            ).setParameter("ids", ids)
            .resultList
            .map {
                OwnerContact(
                    it.get("id", String::class.java),
                    it.get("name", String::class.java),
                    it.get("email", String::class.java),
                    it.get("phone", String::class.java),
                    it.get("active", Boolean::class.javaObjectType),
                )
            }
    }
}
