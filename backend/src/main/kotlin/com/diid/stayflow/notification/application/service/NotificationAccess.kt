package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.NotificationActorInput
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessFacts
import com.diid.stayflow.notification.application.port.outbound.NotificationSubscription
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.service.NotificationAccessPolicy
import java.time.Clock

class NotificationAccess(
    private val context: NotificationAccessContext,
    private val clock: Clock,
    private val subscription: NotificationSubscription,
    private val policy: NotificationAccessPolicy = NotificationAccessPolicy(),
    private val owners: NotificationOwnerAccessContext =
        NotificationOwnerAccessContext {
            _,
            _,
            ->
            NotificationOwnerAccessFacts(false, false, false)
        },
) {
    /**
     * Returns whose inbox [actor] may use in [scope]: their own staff inbox, or the Owner inbox of an accommodation they own.
     * A Staff needs a usable plan; an Owner does not, because the plan expiry reminder is delivered to their inbox.
     */
    fun require(
        actor: NotificationActorInput,
        scope: String,
    ): NotificationRecipient = recipient(actor, scope, planRequired = true)

    /** As [require] without the plan: a Staff of a hotel whose plan ended can still unregister a device when signing out. */
    fun requireWithoutPlan(
        actor: NotificationActorInput,
        scope: String,
    ): NotificationRecipient = recipient(actor, scope, planRequired = false)

    private fun recipient(
        actor: NotificationActorInput,
        scope: String,
        planRequired: Boolean,
    ): NotificationRecipient {
        if (actor.kind == "OWNER") {
            val facts = owners.read(actor.id, scope)
            policy.requireOwner(actor.kind, actor.id, facts.active, facts.ownsAccommodation, facts.accommodationActive)
            return NotificationRecipient(NotificationAudience.OWNER, actor.id)
        }
        notificationRequire(actor.kind == "STAFF", NotificationFailureKind.FORBIDDEN, "Notifications require staff or an Owner")
        notificationRequire(actor.accommodationId == scope, NotificationFailureKind.NOT_FOUND, "Accommodation was not found")
        if (planRequired) subscription.requireAssigned(scope)
        val facts = context.read(actor.id, scope)
        policy.requireStaff(
            actor.kind,
            actor.id,
            actor.accommodationId,
            scope,
            facts.active,
            facts.accommodationActive,
            facts.manager,
            facts.shiftStartedAt,
            facts.shiftExpectedEndAt,
            facts.shiftEndedAt,
            clock.instant(),
        )
        return NotificationRecipient.staff(actor.id)
    }

    /** Admin inboxes are platform-wide; the authenticated actor must be an Admin and only reads its own. */
    fun requireAdmin(actor: NotificationActorInput): NotificationRecipient {
        notificationRequire(actor.kind == "ADMIN", NotificationFailureKind.FORBIDDEN, "Admin notifications require an Admin")
        return NotificationRecipient(NotificationAudience.ADMIN, actor.id)
    }

    /** Agency inboxes are platform-wide too; an Agency reads only its own. */
    fun requireAgency(actor: NotificationActorInput): NotificationRecipient {
        notificationRequire(actor.kind == "AGENCY", NotificationFailureKind.FORBIDDEN, "Agency notifications require an Agency")
        return NotificationRecipient(NotificationAudience.AGENCY, actor.id)
    }
}
