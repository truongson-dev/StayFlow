package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.domain.port.outbound.AdminAccountDirectory
import com.diid.stayflow.authentication.domain.port.outbound.AdminContact
import jakarta.persistence.EntityManager

class JpaAdminAccountDirectory(
    private val em: EntityManager,
) : AdminAccountDirectory {
    override fun activeIds() =
        em
            .createQuery("select a.id from AdminAccountJpaEntity a where a.active = true", String::class.java)
            .resultList
            .toSet()

    override fun activeContacts() =
        em
            .createQuery(
                "select a.id, a.name, a.email from AdminAccountJpaEntity a where a.active = true order by a.name, a.id",
                Array<Any>::class.java,
            ).resultList
            .map { AdminContact(it[0] as String, it[1] as String, it[2] as String) }
}
