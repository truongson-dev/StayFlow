package com.diid.stayflow.property.domain.model

import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.invalid
import java.time.Instant

enum class CatalogKind {
    FLOOR,
    ROOM_TYPE,
    ROOM_STATUS,
    ROOM,
}

sealed interface CatalogResource {
    val id: String
    val accommodationId: String
    val code: String
    val isActive: Boolean
    val createdAt: Instant
    val updatedAt: Instant
    val kind: CatalogKind

    fun deactivate(now: Instant): CatalogResource

    fun activate(now: Instant): CatalogResource
}

internal fun validateCatalog(
    id: String,
    scope: String,
    code: String,
    name: String?,
) {
    if (id.isBlank() || scope.isBlank() || code.isBlank() ||
        name?.isBlank() == true
    ) {
        invalid("Identifiers, code and supplied name must not be blank")
    }
}

internal fun requireActive(active: Boolean) {
    if (!active) conflict("Resource has already been deactivated", "PROPERTY_ALREADY_INACTIVE")
}

internal fun requireInactive(active: Boolean) {
    if (active) conflict("Resource is already active", "PROPERTY_ALREADY_ACTIVE")
}
