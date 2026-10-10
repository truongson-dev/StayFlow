package com.diid.stayflow.notification.application.port.outbound

import com.diid.stayflow.notification.application.command.NotificationActorInput
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import java.time.Instant

interface NotificationIdentity {
    fun current(): NotificationActorInput

    /** Whether the signed-in request came through the private admin network; false when there is none. */
    fun viaAdminNetwork(): Boolean

    /** [viaAdminNetwork] is the origin of the connection the token arrived on; an Admin token is refused without it. */
    fun authenticate(
        token: String,
        viaAdminNetwork: Boolean = false,
    ): NotificationActorInput
}

interface NotificationUnitOfWork {
    fun <T> execute(block: () -> T): T

    fun afterRollback(action: () -> Unit)
}

fun interface NotificationAccessContext {
    fun read(
        staffId: String,
        accommodationId: String,
    ): NotificationAccessFacts
}

data class NotificationAccessFacts(
    val active: Boolean,
    val accommodationActive: Boolean,
    val manager: Boolean,
    val shiftStartedAt: Instant?,
    val shiftExpectedEndAt: Instant?,
    val shiftEndedAt: Instant?,
)

fun interface NotificationOwnerAccessContext {
    fun read(
        ownerId: String,
        accommodationId: String,
    ): NotificationOwnerAccessFacts
}

data class NotificationOwnerAccessFacts(
    val active: Boolean,
    val ownsAccommodation: Boolean,
    val accommodationActive: Boolean,
)

/**
 * Requires the hotel's plan to be usable (assigned and not expired). It does not decide who the actor is; an Owner keeps
 * the inbox without a plan because the expiry reminder lives there.
 */
fun interface NotificationSubscription {
    fun requireAssigned(accommodationId: String)
}

/** Whether an Agency holds a platform permission now; an inactive or unknown Agency holds none. */
fun interface NotificationAgencyPermissions {
    fun allows(
        agencyId: String,
        permission: String,
    ): Boolean
}

/** Metadata-only invalidation, published only after commit; [accommodationId] is null for the Admin and Agency inboxes. */
fun interface NotificationUpdates {
    fun changed(
        accommodationId: String?,
        recipient: NotificationRecipient,
    )
}
