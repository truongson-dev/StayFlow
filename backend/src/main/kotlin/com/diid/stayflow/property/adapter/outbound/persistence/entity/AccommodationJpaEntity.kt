package com.diid.stayflow.property.adapter.outbound.persistence.entity
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "accommodations")
open class AccommodationJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "owner_id", columnDefinition = "text")
    open var ownerId: String = "",
    @field:Column(name = "name", columnDefinition = "text")
    open var name: String = "",
    @field:Column(name = "code", columnDefinition = "text")
    open var code: String = "",
    @field:Column(name = "type", columnDefinition = "text")
    open var type: String = "",
    @field:Column(name = "address", columnDefinition = "text")
    open var address: String? = null,
    @field:Column(name = "hotline", columnDefinition = "text")
    open var hotline: String? = null,
    @field:Column(name = "email", columnDefinition = "text")
    open var email: String? = null,
    @field:Column(name = "status", columnDefinition = "text")
    open var status: String = "",
    @field:Column(name = "deleted_at")
    open var deletedAt: Instant? = null,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
    @field:Column(name = "agency_id", columnDefinition = "text")
    open var agencyId: String? = null,
    @field:Column(name = "time_zone", columnDefinition = "text")
    open var timeZone: String = "",
    @field:Column(name = "pms_profile_id", columnDefinition = "text")
    open var pmsProfileId: String = "",
    @field:Column(name = "pms_catalog_synced_at")
    open var pmsCatalogSyncedAt: Instant? = null,
    @field:Column(name = "pms_catalog_currency", columnDefinition = "text")
    open var pmsCatalogCurrency: String? = null,
)
