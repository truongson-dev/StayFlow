package com.diid.stayflow.property.domain.port.outbound
import com.diid.stayflow.property.domain.model.Accommodation

interface AccommodationRepository {
    /** Serializes organization changes and hotel creation for an Owner, including an Owner with no hotels yet. */
    fun lockOwnerAgencyAssignment(ownerId: String)

    fun find(
        id: String,
        lock: Boolean = false,
    ): Accommodation?

    fun findSnapshot(id: String): Accommodation? = find(id)

    fun list(
        ownerId: String?,
        accommodationId: String?,
        offset: Int,
        limit: Int,
    ): List<Accommodation>

    fun listByAgency(
        agencyId: String,
        offset: Int,
        limit: Int,
    ): List<Accommodation>

    fun listByAgencyScope(
        agencyId: String,
        allowedIds: Set<String>?,
        offset: Int,
        limit: Int,
    ): List<Accommodation>

    fun listOwnedIds(
        ownerId: String?,
        agencyId: String?,
    ): Set<String>

    fun findManagedOwner(
        ownerId: String,
        agencyId: String,
        lock: Boolean = false,
        allowedIds: Set<String>? = null,
    ): Accommodation?

    fun save(accommodation: Accommodation): Accommodation
}
