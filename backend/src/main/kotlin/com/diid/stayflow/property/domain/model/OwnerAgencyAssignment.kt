package com.diid.stayflow.property.domain.model

import com.diid.stayflow.property.domain.exception.conflict

/** Only non-deleted hotels share one Owner organization; deleted hotels retain their historic Agency and are ignored. */
object OwnerAgencyAssignment {
    fun requireOrganization(
        hotels: Iterable<Accommodation>,
        organizationId: String?,
    ) {
        if (hotels.any { it.deletedAt == null && it.agencyId != organizationId }) {
            conflict("An Owner's hotels must belong to one Agency organization", "PROPERTY_OWNER_AGENCY_MISMATCH")
        }
    }
}
