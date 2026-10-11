package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.EinvoiceActor
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAccommodations
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuthorization
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceIdentity
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceSubscription
import com.diid.stayflow.einvoice.domain.exception.conflict
import com.diid.stayflow.einvoice.domain.exception.missing
import com.diid.stayflow.einvoice.domain.model.EinvoiceAccommodation
import com.diid.stayflow.einvoice.domain.model.EinvoiceActorRef
import java.time.Clock
import java.time.Instant

/** The accommodation an e-invoice call works in, its business date and (for actor calls) the author. */
class EinvoiceScope(
    val accommodation: EinvoiceAccommodation,
    val caller: EinvoiceActor?,
    val now: Instant,
) {
    val id get() = accommodation.id
    val today get() = accommodation.today(now)
    val actor get() = caller?.let { EinvoiceActorRef(it.type, it.id) }

    fun verifier() = caller ?: error("Verification requires an actor")
}

class EinvoiceAccess(
    private val identity: EinvoiceIdentity,
    private val authorization: EinvoiceAuthorization,
    private val accommodations: EinvoiceAccommodations,
    private val subscription: EinvoiceSubscription,
    private val clock: Clock,
) {
    /** Authorizes before reading the accommodation so a foreign scope never leaks its settings. */
    fun require(
        accommodationId: String,
        permission: String,
        write: Boolean = false,
    ): EinvoiceScope {
        val actor = identity.current()
        authorization.require(actor, accommodationId, permission)
        return scope(accommodationId, actor, write)
    }

    /** System ports trust their caller; writes still honour the PMS mode. */
    fun system(
        accommodationId: String,
        write: Boolean,
    ): EinvoiceScope {
        if (accommodationId.isBlank()) missing("Accommodation not found")
        return scope(accommodationId, null, write)
    }

    /**
     * The scope of a draft StayFlow creates on its own after a checkout, or null when the property's plan does not include
     * e-invoicing (or it has no usable plan): then no draft is made and the job is done, never retried.
     */
    fun automaticDraft(accommodationId: String): EinvoiceScope? =
        system(accommodationId, write = true).takeIf { subscription.includes(it.id, EinvoicePermission.INVOICE_CREATE) }

    fun now(): Instant = clock.instant()

    private fun scope(
        accommodationId: String,
        actor: EinvoiceActor?,
        write: Boolean,
    ): EinvoiceScope {
        val accommodation = accommodations.read(accommodationId)
        if (write && !accommodation.native) {
            conflict("E-invoice writes run only when StayFlow is the accommodation's PMS", "EINVOICE_PMS_MODE_EXTERNAL")
        }
        return EinvoiceScope(accommodation, actor, clock.instant())
    }
}

object EinvoicePermission {
    const val INVOICE_READ = "einvoice.invoice.read"
    const val INVOICE_CREATE = "einvoice.invoice.create"
    const val INVOICE_UPDATE = "einvoice.invoice.update"
    const val INVOICE_ISSUE = "einvoice.invoice.issue"
    const val INVOICE_CANCEL = "einvoice.invoice.cancel"
    const val PROVIDER_MANAGE = "einvoice.provider.manage"
}
