package com.diid.stayflow.property.application.query
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.model.PropertyActor
import java.time.Instant

data class PageQuery(
    val page: Int = 0,
    val size: Int = 20,
) {
    init {
        if (page < 0 || size !in 1..100 || page.toLong() * size > Int.MAX_VALUE) invalid("Invalid pagination")
    }

    val offset: Int get() = page * size
}

data class ListAccommodationsQuery(
    val actor: PropertyActor,
    val pagination: PageQuery = PageQuery(),
)

data class ReadAccommodationQuery(
    val actor: PropertyActor,
    val accommodationId: String,
)

data class ListResourcesQuery(
    val actor: PropertyActor,
    val accommodationId: String,
    val kind: CatalogKind,
    val active: Boolean? = true,
    val pagination: PageQuery = PageQuery(),
)

data class ReadResourceQuery(
    val actor: PropertyActor,
    val accommodationId: String,
    val kind: CatalogKind,
    val resourceId: String,
)

/** Out-of-order periods overlapping `[from, until)` (B57). */
data class RoomOutOfOrderFactsQuery(
    val accommodationId: String,
    val from: Instant,
    val until: Instant,
)

/** A null room set reads every room of the accommodation; ids outside the accommodation are never returned. */
data class RoomAvailabilityFactsQuery(
    val accommodationId: String,
    val roomIds: Set<String>? = null,
)
