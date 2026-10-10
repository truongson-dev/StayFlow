package com.diid.stayflow.property.domain.model

/** Property's actor vocabulary. Provider-specific identity codes are translated only at application adapters. */
enum class PropertyActorKind {
    OWNER,
    STAFF,
    GUEST,
    AGENCY,
    ADMIN,
}

data class PropertyActor(
    val kind: PropertyActorKind,
    val id: String,
    val accommodationId: String?,
    val agencyOrganizationId: String? = if (kind == PropertyActorKind.AGENCY) id else null,
    /** Null means organization-wide access; an empty set grants no customer access. */
    val agencyAccommodationIds: Set<String>? = null,
)
