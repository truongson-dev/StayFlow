package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.outbound.BillingAccommodations
import com.diid.stayflow.billing.application.port.outbound.BillingAuthorization
import com.diid.stayflow.billing.application.port.outbound.BillingIdentity
import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.BillingAccommodation
import com.diid.stayflow.billing.domain.model.BillingActorRef
import java.time.Clock
import java.time.Instant

/** The accommodation a billing call works in and (for actor calls) the author. */
class BillingScope(
    val accommodation: BillingAccommodation,
    val actor: BillingActorRef?,
    val now: Instant,
) {
    val id get() = accommodation.id

    fun author() = actor ?: error("Billing write requires an actor")
}

class BillingAccess(
    private val identity: BillingIdentity,
    private val authorization: BillingAuthorization,
    private val accommodations: BillingAccommodations,
    private val clock: Clock,
) {
    /** Authorizes before reading the accommodation so a foreign scope never leaks its settings. */
    fun require(
        accommodationId: String,
        permission: String,
        write: Boolean = false,
    ): BillingScope {
        val actor = identity.current()
        authorization.require(actor, accommodationId, permission)
        return scope(accommodationId, BillingActorRef(actor.type, actor.id), write)
    }

    /** Whether the scope's actor holds [permission] too; a system call does. */
    fun allows(
        scope: BillingScope,
        permission: String,
    ): Boolean = scope.actor == null || authorization.allows(identity.current(), scope.id, permission)

    /** System ports trust their caller; writes still honour the PMS mode. */
    fun system(
        accommodationId: String,
        write: Boolean,
        actor: BillingActorRef? = null,
    ): BillingScope {
        if (accommodationId.isBlank()) missing("Accommodation not found")
        return scope(accommodationId, actor, write)
    }

    private fun scope(
        accommodationId: String,
        actor: BillingActorRef?,
        write: Boolean,
    ): BillingScope {
        val accommodation = accommodations.read(accommodationId)
        if (write && !accommodation.native) {
            conflict("Billing writes run only when StayFlow is the accommodation's PMS", "BILLING_PMS_MODE_EXTERNAL")
        }
        return BillingScope(accommodation, actor, clock.instant())
    }
}

object BillingPermission {
    const val FOLIO_READ = "billing.folio.read"
    const val FOLIO_ADJUST = "billing.folio.adjust"
    const val PAYMENT_CREATE = "billing.payment.create"
    const val PAYMENT_REFUND = "billing.payment.refund"

    /** Settles a folio's remaining balance with a receivable ("Chuyển công nợ"): extends credit to the debtor. */
    const val FOLIO_TRANSFER_RECEIVABLE = "billing.folio.transfer_receivable"

    /** What a debtor owes is finance's to show: holding the transfer alone does not reveal it. */
    const val DEBT_READ = "finance.debt.read"
}
