package com.diid.stayflow.authentication.adapter.outbound.persistence.mapper

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.OwnerAccountJpaEntity
import com.diid.stayflow.authentication.domain.model.AccountProfile
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType

/** Maps identity-owned fields only; application integration supplies property availability separately. */
class AccountPersistenceMapper {
    fun toProfile(row: OwnerAccountJpaEntity) =
        AccountProfile(
            subject = Subject(SubjectType.OWNER, row.id, null),
            email = row.email,
            active = row.active,
            name = row.name,
            phone = row.phone,
        )
}
