package com.diid.stayflow.property.application.query
import com.diid.stayflow.property.domain.model.PropertyActor

data class ReadRoomTypeQuery(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
)

data class ListRoomTypesQuery(
    val actor: PropertyActor,
    val accommodationId: String,
    val active: Boolean? = true,
    val pagination: PageQuery = PageQuery(),
)
