package com.diid.stayflow.staff.adapter.outbound.persistence.mapper

import com.diid.stayflow.staff.adapter.outbound.persistence.entity.StaffActivityJpaEntity
import com.diid.stayflow.staff.domain.model.StaffActivity

class StaffActivityPersistenceMapper {
    fun toDomain(row: StaffActivityJpaEntity) =
        StaffActivity(
            row.id,
            row.accommodationId,
            row.staffId,
            row.shiftId,
            row.action,
            row.targetType,
            row.targetId,
            row.details,
            row.occurredAt,
        )

    fun toEntity(value: StaffActivity) =
        StaffActivityJpaEntity(
            value.id,
            value.accommodationId,
            value.staffId,
            value.shiftId,
            value.action,
            value.targetType,
            value.targetId,
            value.details,
            value.occurredAt,
        )
}
