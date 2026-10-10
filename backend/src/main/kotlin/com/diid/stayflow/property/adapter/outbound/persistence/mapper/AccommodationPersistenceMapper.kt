package com.diid.stayflow.property.adapter.outbound.persistence.mapper

import com.diid.stayflow.property.adapter.outbound.persistence.entity.AccommodationJpaEntity
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.PmsCatalogCurrency
import com.diid.stayflow.property.domain.model.PmsCatalogSync
import java.time.Instant

/** Fresh scalar storage view, never a managed persistence entity. */
data class AccommodationSnapshot(
    val id: String,
    val ownerId: String,
    val name: String,
    val code: String,
    val type: String,
    val address: String?,
    val hotline: String?,
    val email: String?,
    val status: String,
    val deletedAt: Instant?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val agencyId: String? = null,
    val timeZone: String,
    val pmsProfileId: String,
    val pmsCatalogSyncedAt: Instant? = null,
    val pmsCatalogCurrency: String? = null,
)

class AccommodationPersistenceMapper {
    fun toDomain(row: AccommodationJpaEntity): Accommodation =
        toDomain(
            AccommodationSnapshot(
                row.id,
                row.ownerId,
                row.name,
                row.code,
                row.type,
                row.address,
                row.hotline,
                row.email,
                row.status,
                row.deletedAt,
                row.createdAt,
                row.updatedAt,
                row.agencyId,
                row.timeZone,
                row.pmsProfileId,
                row.pmsCatalogSyncedAt,
                row.pmsCatalogCurrency,
            ),
        )

    fun toDomain(row: AccommodationSnapshot): Accommodation =
        Accommodation.rehydrate(
            row.id,
            row.ownerId,
            row.name,
            row.code,
            row.type,
            row.address,
            row.hotline,
            row.email,
            row.status,
            row.deletedAt,
            row.createdAt,
            row.updatedAt,
            row.agencyId,
            row.timeZone,
            row.pmsProfileId,
            row.pmsCatalogSyncedAt?.let { PmsCatalogSync(it, PmsCatalogCurrency.valueOf(checkNotNull(row.pmsCatalogCurrency))) },
        )

    fun toEntity(value: Accommodation) =
        AccommodationJpaEntity(
            value.id,
            value.ownerId,
            value.name,
            value.code,
            value.type,
            value.address,
            value.hotline,
            value.email,
            value.status,
            value.deletedAt,
            value.createdAt,
            value.updatedAt,
            value.agencyId,
            value.timeZone,
            value.pmsProfileId,
            value.pmsCatalogSync?.at,
            value.pmsCatalogSync?.currency?.name,
        )
}
