package com.diid.stayflow.staff.adapter.outbound.persistence.mapper

import com.diid.stayflow.staff.adapter.outbound.persistence.entity.StaffProfileJpaEntity
import com.diid.stayflow.staff.domain.model.StaffProfile
import java.time.Instant

/** Non-managed scalar projection; raw storage values still pass through the canonical mapper. */
data class StaffProfileSnapshot(
    val id: String,
    val accommodationId: String,
    val email: String,
    val name: String,
    val phone: String?,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)

class StaffProfilePersistenceMapper {
    fun toDomain(row: StaffProfileJpaEntity): StaffProfile =
        toDomain(
            StaffProfileSnapshot(row.id, row.accommodationId, row.email, row.name, row.phone, row.active, row.createdAt, row.updatedAt),
        )

    fun toDomain(row: StaffProfileSnapshot): StaffProfile =
        StaffProfile.rehydrate(
            row.id,
            row.accommodationId,
            StaffProfile.normalizeEmail(row.email),
            row.name,
            row.phone,
            row.active,
            row.createdAt,
            row.updatedAt,
        )

    fun toEntity(value: StaffProfile) =
        StaffProfileJpaEntity(
            value.id,
            value.accommodationId,
            value.email,
            value.name,
            value.phone,
            value.active,
            value.createdAt,
            value.updatedAt,
        )
}
