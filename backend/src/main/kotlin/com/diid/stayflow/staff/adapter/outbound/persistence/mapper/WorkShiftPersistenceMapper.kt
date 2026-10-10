package com.diid.stayflow.staff.adapter.outbound.persistence.mapper

import com.diid.stayflow.staff.adapter.outbound.persistence.entity.WorkShiftJpaEntity
import com.diid.stayflow.staff.domain.model.WorkShift

class WorkShiftPersistenceMapper {
    fun toDomain(row: WorkShiftJpaEntity) =
        WorkShift.rehydrate(
            row.id,
            row.accommodationId,
            row.staffId,
            row.startedAt,
            row.expectedEndAt,
            row.endedAt,
            row.endReason,
            row.createdAt,
            row.updatedAt,
        )

    fun toEntity(value: WorkShift) =
        WorkShiftJpaEntity(
            value.id,
            value.accommodationId,
            value.staffId,
            value.startedAt,
            value.expectedEndAt,
            value.endedAt,
            value.endReason,
            value.createdAt,
            value.updatedAt,
        )
}
