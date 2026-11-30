package com.diid.stayflow.agency.adapter.outbound.persistence.mapper

import com.diid.stayflow.agency.adapter.outbound.persistence.entity.AgencyAccountJpaEntity
import com.diid.stayflow.agency.domain.model.AgencyAccount

class AgencyPersistenceMapper {
    fun toDomain(row: AgencyAccountJpaEntity) =
        AgencyAccount.rehydrate(row.id, row.email, row.name, row.phone, row.active, row.createdAt, row.updatedAt)

    fun toEntity(account: AgencyAccount) =
        AgencyAccountJpaEntity(
            account.id,
            account.email,
            account.name,
            account.phone,
            account.active,
            account.createdAt,
            account.updatedAt,
        )
}
