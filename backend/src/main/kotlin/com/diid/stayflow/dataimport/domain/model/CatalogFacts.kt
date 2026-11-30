package com.diid.stayflow.dataimport.domain.model

/** What the hotel already has, as the import compares it with the file. Ids belong to the owning contexts. */
data class FloorFact(
    val id: String,
    val code: String,
    val name: String,
    val order: Int,
    val active: Boolean,
)

data class RateFact(
    val day: Long,
    val firstHour: Long,
    val extraHour: Long,
    val overnight: Long,
)

data class RoomTypeFact(
    val id: String,
    val code: String,
    val name: String,
    val standardAdult: Int,
    val standardChildren: Int,
    val maxAdult: Int,
    val maxChildren: Int,
    val active: Boolean,
    /** Null while the room type has no price yet. */
    val rate: RateFact? = null,
)

data class RoomFact(
    val id: String,
    val code: String,
    val name: String?,
    val roomTypeId: String,
    val floorId: String,
    val roomStatusId: String,
    val active: Boolean,
)

data class ItemFact(
    val id: String,
    val code: String,
    val name: String,
    val type: String,
    val group: String,
    val unit: String,
    val price: Long,
    val hasVat: Boolean,
    val lowThreshold: Int,
    val active: Boolean,
)

data class SupplierFact(
    val id: String,
    val code: String,
    val name: String,
    val phone: String?,
    val email: String?,
    val taxCode: String?,
    val address: String?,
    val note: String?,
    val active: Boolean,
)

data class CatalogFacts(
    val floors: List<FloorFact>,
    val roomTypes: List<RoomTypeFact>,
    val rooms: List<RoomFact>,
    /** The status a new room starts in; null when the hotel has no active READY status. */
    val readyRoomStatusId: String?,
) {
    companion object {
        /** A hotel whose property catalog was not read. */
        val NONE = CatalogFacts(emptyList(), emptyList(), emptyList(), null)
    }
}
