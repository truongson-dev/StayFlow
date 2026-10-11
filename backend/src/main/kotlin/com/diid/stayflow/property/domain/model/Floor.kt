package com.diid.stayflow.property.domain.model

import java.time.Instant

class Floor private constructor(
    override val id: String,
    override val accommodationId: String,
    override val code: String,
    val name: String,
    val sortOrder: Int,
    override val isActive: Boolean = true,
    override val createdAt: Instant,
    override val updatedAt: Instant,
) : CatalogResource {
    override val kind = CatalogKind.FLOOR

    init {
        validateCatalog(id, accommodationId, code, name)
    }

    override fun deactivate(now: Instant): Floor {
        requireActive(isActive)
        return copy(isActive = false, updatedAt = now)
    }

    override fun activate(now: Instant): Floor {
        requireInactive(isActive)
        return copy(isActive = true, updatedAt = now)
    }

    fun changeDetails(
        code: String,
        name: String,
        sortOrder: Int,
        now: Instant,
    ): Floor {
        requireActive(isActive)
        return copy(code = code, name = name, sortOrder = sortOrder, updatedAt = now)
    }

    private fun copy(
        code: String = this.code,
        name: String = this.name,
        sortOrder: Int = this.sortOrder,
        isActive: Boolean = this.isActive,
        updatedAt: Instant = this.updatedAt,
    ) = Floor(id, accommodationId, code, name, sortOrder, isActive, createdAt, updatedAt)

    private fun state() = listOf(id, accommodationId, code, name, sortOrder, isActive, createdAt, updatedAt)

    override fun equals(other: Any?) = this === other || (other is Floor && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        fun create(
            id: String,
            accommodationId: String,
            code: String,
            name: String,
            sortOrder: Int,
            now: Instant,
        ) = Floor(id, accommodationId, code, name, sortOrder, true, now, now)

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            code: String,
            name: String,
            sortOrder: Int,
            isActive: Boolean,
            createdAt: Instant,
            updatedAt: Instant,
        ) = Floor(id, accommodationId, code, name, sortOrder, isActive, createdAt, updatedAt)
    }
}
