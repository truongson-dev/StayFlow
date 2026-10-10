package com.diid.stayflow.property.domain.model

import com.diid.stayflow.property.domain.exception.invalid
import java.time.Instant

class RoomType private constructor(
    override val id: String,
    override val accommodationId: String,
    override val code: String,
    val name: String,
    val standardAdult: Int,
    val standardChildren: Int,
    val maxAdult: Int,
    val maxChildren: Int,
    override val isActive: Boolean = true,
    override val createdAt: Instant,
    override val updatedAt: Instant,
) : CatalogResource {
    override val kind = CatalogKind.ROOM_TYPE

    init {
        validateCatalog(id, accommodationId, code, name)
        if (standardAdult < 0 || standardChildren < 0 || maxAdult < standardAdult ||
            maxChildren < standardChildren
        ) {
            invalid("Room capacity does not satisfy standard and maximum limits", "PROPERTY_ROOM_CAPACITY_INVALID")
        }
    }

    override fun deactivate(now: Instant): RoomType {
        requireActive(isActive)
        return copy(isActive = false, updatedAt = now)
    }

    override fun activate(now: Instant): RoomType {
        requireInactive(isActive)
        return copy(isActive = true, updatedAt = now)
    }

    fun changeDetails(
        code: String,
        name: String,
        standardAdult: Int,
        standardChildren: Int,
        maxAdult: Int,
        maxChildren: Int,
        now: Instant,
    ): RoomType {
        requireActive(isActive)
        return copy(
            code = code,
            name = name,
            standardAdult = standardAdult,
            standardChildren = standardChildren,
            maxAdult = maxAdult,
            maxChildren = maxChildren,
            updatedAt = now,
        )
    }

    private fun copy(
        code: String = this.code,
        name: String = this.name,
        standardAdult: Int = this.standardAdult,
        standardChildren: Int = this.standardChildren,
        maxAdult: Int = this.maxAdult,
        maxChildren: Int = this.maxChildren,
        isActive: Boolean = this.isActive,
        updatedAt: Instant = this.updatedAt,
    ) = RoomType(id, accommodationId, code, name, standardAdult, standardChildren, maxAdult, maxChildren, isActive, createdAt, updatedAt)

    private fun state() =
        listOf(id, accommodationId, code, name, standardAdult, standardChildren, maxAdult, maxChildren, isActive, createdAt, updatedAt)

    override fun equals(other: Any?) = this === other || (other is RoomType && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        fun create(
            id: String,
            accommodationId: String,
            code: String,
            name: String,
            standardAdult: Int,
            standardChildren: Int,
            maxAdult: Int,
            maxChildren: Int,
            now: Instant,
        ) = RoomType(id, accommodationId, code, name, standardAdult, standardChildren, maxAdult, maxChildren, true, now, now)

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            code: String,
            name: String,
            standardAdult: Int,
            standardChildren: Int,
            maxAdult: Int,
            maxChildren: Int,
            isActive: Boolean,
            createdAt: Instant,
            updatedAt: Instant,
        ) = RoomType(
            id,
            accommodationId,
            code,
            name,
            standardAdult,
            standardChildren,
            maxAdult,
            maxChildren,
            isActive,
            createdAt,
            updatedAt,
        )
    }
}
