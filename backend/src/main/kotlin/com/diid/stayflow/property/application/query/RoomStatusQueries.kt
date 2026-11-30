package com.diid.stayflow.property.application.query
import com.diid.stayflow.property.domain.model.PropertyActor

data class ReadRoomStatusQuery(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
)

data class ListRoomStatusesQuery(
    val actor: PropertyActor,
    val accommodationId: String,
    val active: Boolean? = true,
    val pagination: PageQuery = PageQuery(),
)
