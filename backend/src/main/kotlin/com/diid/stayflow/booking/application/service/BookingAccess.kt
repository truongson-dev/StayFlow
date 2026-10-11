package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingAccommodations
import com.diid.stayflow.booking.application.port.outbound.BookingAuthorization
import com.diid.stayflow.booking.application.port.outbound.BookingIdentity
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.forbidden
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingActorRef
import java.time.Clock
import java.time.Instant

/** The accommodation a booking call works in and (for actor calls) the author. */
class BookingScope(
    val accommodation: BookingAccommodation,
    val actor: BookingActorRef?,
    val now: Instant,
) {
    val id get() = accommodation.id

    /** The owner or staff member creating a booking; a guest never creates one. */
    fun author() = actor?.takeUnless { it.guest } ?: error("Booking write requires an owner or staff actor")

    /** The actor id stored in checkout `*_by` columns; a guest writes as its reservation. */
    fun actorId() = actor?.id ?: error("Checkout steps require an actor")
}

class BookingAccess(
    private val identity: BookingIdentity,
    private val authorization: BookingAuthorization,
    private val accommodations: BookingAccommodations,
    private val clock: Clock,
    private val subscription: com.diid.stayflow.booking.application.port.outbound.BookingSubscription,
) {
    /**
     * Authorizes every permission before reading the accommodation so a foreign scope never leaks its settings;
     * writes pass the PMS gate (contract 00 §2).
     */
    fun require(
        accommodationId: String,
        vararg permissions: String,
        write: Boolean = false,
    ): BookingScope {
        val actor = identity.current()
        permissions.forEach { authorization.require(actor, accommodationId, it) }
        return scope(accommodationId, BookingActorRef(actor.type, actor.id), write)
    }

    /**
     * A front-desk operation every hotel runs whoever its PMS is: admitting a declared group to a room and checking the
     * room out. It authorizes like [require] but skips the PMS gate; the caller keeps money out of every stay that is
     * not [com.diid.stayflow.booking.domain.model.StayKind.priced] and gates a priced one with [requireFolio].
     */
    fun requireDesk(
        accommodationId: String,
        vararg permissions: String,
    ): BookingScope = require(accommodationId, *permissions, write = false)

    /**
     * The PMS gate of a [requireDesk] scope that reached a stay StayFlow prices and bills: its money moves only while
     * StayFlow is the accommodation's PMS.
     */
    fun requireFolio(scope: BookingScope) {
        if (!scope.accommodation.native) externalPms()
    }

    /** Authorizes one alternative before scope lookup; duty refusal is retained when no alternative grants access. */
    fun requireAny(
        accommodationId: String,
        permission: String,
        vararg alternatives: String,
        write: Boolean = false,
    ): BookingScope {
        val actor = identity.current()
        val permissions = listOf(permission) + alternatives
        var denial: BookingOperationException? = null
        for (candidate in permissions) {
            try {
                authorization.require(actor, accommodationId, candidate)
            } catch (failure: BookingOperationException) {
                if (failure.kind != BookingOperationFailureKind.FORBIDDEN) throw failure
                if (denial == null || failure.code == "WORK_SHIFT_REQUIRED") denial = failure
                continue
            }
            return scope(accommodationId, BookingActorRef(actor.type, actor.id), write)
        }
        throw checkNotNull(denial)
    }

    /** Whether the scope's actor holds [permission] too; a system call does. */
    fun allows(
        scope: BookingScope,
        permission: String,
    ): Boolean = scope.actor == null || authorization.allows(identity.current(), scope.id, permission)

    /** Folio amounts go to an actor holding `billing.folio.read` only (decision I9); a system call sees them. */
    fun seesFolio(scope: BookingScope): Boolean =
        scope.actor == null || authorization.allows(identity.current(), scope.id, BookingPermission.FOLIO_READ)

    /** Checked-in names of occupants without a profile are personal data: `guest.identity.read` holders only. */
    fun seesIdentityNames(scope: BookingScope): Boolean =
        scope.actor == null || authorization.allows(identity.current(), scope.id, BookingPermission.IDENTITY_READ)

    /**
     * A guest's own stay: only a Guest ACCESS JWT passes (`BOOKING_FORBIDDEN` otherwise); the scope is the stay's
     * accommodation and the actor its reservation. Returns the scope; `scope.actor.id` is the reservation id.
     */
    fun guest(write: Boolean): BookingScope {
        val actor = identity.current()
        if (actor.type != BookingActorRef.GUEST) forbidden()
        val accommodationId = actor.accommodationId?.takeIf { it.isNotBlank() } ?: forbidden()
        subscription.requireAssigned(accommodationId)
        return scope(accommodationId, BookingActorRef(actor.type, actor.id), write)
    }

    /** System ports and jobs trust their caller; writes still honour the PMS mode. */
    fun system(
        accommodationId: String,
        write: Boolean,
    ): BookingScope {
        if (accommodationId.isBlank()) missing("Accommodation not found")
        return scope(accommodationId, null, write)
    }

    private fun scope(
        accommodationId: String,
        actor: BookingActorRef?,
        write: Boolean,
    ): BookingScope {
        val accommodation = accommodations.read(accommodationId)
        if (write && !accommodation.native) externalPms()
        return BookingScope(accommodation, actor, clock.instant())
    }

    private fun externalPms(): Nothing =
        conflict("Booking writes run only when StayFlow is the accommodation's PMS", "BOOKING_PMS_MODE_EXTERNAL")
}

object BookingPermission {
    const val BOOKING_READ = "booking.booking.read"
    const val BOOKING_CREATE = "booking.booking.create"
    const val BOOKING_UPDATE = "booking.booking.update"
    const val BOOKING_CANCEL = "booking.booking.cancel"
    const val STAY_CHECK_IN = "booking.stay.check_in"
    const val STAY_CHECK_OUT = "booking.stay.check_out"
    const val STAY_REVERSE_CHECK_IN = "booking.stay.reverse_check_in"

    /** Task's permission: its holders may confirm a checkout inspection at the desk (decision K1). */
    const val TASK_COMPLETE = "task.task.complete"

    /** Billing's permission: booking shows folio amounts only to its holders. */
    const val FOLIO_READ = "billing.folio.read"

    /** Billing's permission: reinstating a no-show gives the money it kept back to the stay. */
    const val FOLIO_ADJUST = "billing.folio.adjust"

    /** Guest's permission: booking shows a companion's checked-in name only to its holders. */
    const val IDENTITY_READ = "guest.identity.read"

    /** Reservation's permission: a check-in hands the guest QR over only to a staff member who may issue it. */
    const val QR_GENERATE = "reservation.qr.generate"
}
