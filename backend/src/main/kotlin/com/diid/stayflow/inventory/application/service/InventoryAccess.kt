package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.outbound.InventoryAccommodations
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuthorization
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStays
import com.diid.stayflow.inventory.application.port.outbound.InventoryIdentity
import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.forbidden
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.InventoryAccommodation
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.InventoryBooking
import java.time.Clock
import java.time.Instant

/** The accommodation an inventory call works in and (for actor calls) the author. */
class InventoryScope(
    val accommodation: InventoryAccommodation,
    val actor: InventoryActorRef?,
    val now: Instant,
) {
    val id get() = accommodation.id

    val today get() = accommodation.today(now)

    fun author() = actor ?: error("Inventory write requires an actor")
}

/** A guest acting on their own stay ([reservationId]) through its access token; [booking] is null for a stay without one. */
class GuestScope(
    val scope: InventoryScope,
    val reservationId: String,
    val booking: InventoryBooking?,
)

class InventoryAccess(
    private val identity: InventoryIdentity,
    private val authorization: InventoryAuthorization,
    private val accommodations: InventoryAccommodations,
    private val stays: InventoryGuestStays,
    private val clock: Clock,
    private val subscription: com.diid.stayflow.inventory.application.port.outbound.InventorySubscription,
) {
    /** Authorizes before reading the accommodation so a foreign scope never leaks its settings. */
    fun require(
        accommodationId: String,
        permission: String,
        write: Boolean = false,
    ): InventoryScope {
        val actor = identity.current()
        authorization.require(actor, accommodationId, permission)
        return scope(accommodationId, InventoryActorRef(actor.type, actor.id), write)
    }

    /** Only the guest of a stay in [accommodationId] whose access has not ended; guests hold no staff permission. */
    fun guest(
        accommodationId: String,
        write: Boolean = false,
        ordering: Boolean = false,
    ): GuestScope {
        val actor = identity.current()
        if (actor.type != GUEST || accommodationId.isBlank() || actor.accommodationId != accommodationId) forbidden()
        val scope = scope(accommodationId, InventoryActorRef(actor.type, actor.id), write)
        val stay = stays.find(accommodationId, actor.id)
        if (stay == null || !scope.now.isBefore(stay.expiresAt)) forbidden()
        subscription.requireAssigned(accommodationId)
        if (ordering) subscription.requireFeature(accommodationId, InventoryPermission.ORDER_CREATE)
        return GuestScope(scope, actor.id, stay.booking)
    }

    /** System calls trust their caller; [actor] authors the writes of one made on someone's behalf. */
    fun system(
        accommodationId: String,
        actor: InventoryActorRef? = null,
    ): InventoryScope {
        if (accommodationId.isBlank()) missing("Accommodation not found")
        return scope(accommodationId, actor, false)
    }

    private fun scope(
        accommodationId: String,
        actor: InventoryActorRef?,
        write: Boolean,
    ): InventoryScope {
        val accommodation = accommodations.read(accommodationId)
        if (write && !accommodation.native) {
            conflict("Inventory writes run only when StayFlow is the accommodation's PMS", "INVENTORY_PMS_MODE_EXTERNAL")
        }
        return InventoryScope(accommodation, actor, clock.instant())
    }
}

private const val GUEST = "GUEST"

object InventoryPermission {
    const val SUPPLIER_READ = "inventory.supplier.read"
    const val SUPPLIER_MANAGE = "inventory.supplier.manage"
    const val ITEM_READ = "inventory.item.read"
    const val ITEM_MANAGE = "inventory.item.manage"
    const val DOCUMENT_READ = "inventory.document.read"
    const val DOCUMENT_CREATE = "inventory.document.create"
    const val DOCUMENT_POST = "inventory.document.post"
    const val DOCUMENT_VOID = "inventory.document.void"
    const val ORDER_READ = "inventory.service_order.read"
    const val ORDER_CREATE = "inventory.service_order.create"
    const val ORDER_UPDATE = "inventory.service_order.update"
}
