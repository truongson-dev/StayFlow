package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.outbound.FinanceAccommodations
import com.diid.stayflow.finance.application.port.outbound.FinanceAuthorization
import com.diid.stayflow.finance.application.port.outbound.FinanceIdentity
import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.model.FinanceAccommodation
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import java.time.Clock
import java.time.Instant

/** The accommodation a finance call works in, its business date and (for actor calls) the author. */
class FinanceScope(
    val accommodation: FinanceAccommodation,
    val actor: FinanceActorRef?,
    val now: Instant,
) {
    val id get() = accommodation.id
    val today get() = accommodation.today(now)

    fun author() = actor ?: error("Finance write requires an actor")
}

class FinanceAccess(
    private val identity: FinanceIdentity,
    private val authorization: FinanceAuthorization,
    private val accommodations: FinanceAccommodations,
    private val clock: Clock,
) {
    /** Authorizes before reading the accommodation so a foreign scope never leaks its settings. */
    fun require(
        accommodationId: String,
        permission: String,
        write: Boolean = false,
    ): FinanceScope {
        val actor = identity.current()
        authorization.require(actor, accommodationId, permission)
        return scope(accommodationId, FinanceActorRef(actor.type, actor.id), write)
    }

    /** System ports trust their caller; writes still honour the PMS mode. */
    fun system(
        accommodationId: String,
        actor: FinanceActorRef?,
        write: Boolean,
    ) = scope(accommodationId, actor, write)

    private fun scope(
        accommodationId: String,
        actor: FinanceActorRef?,
        write: Boolean,
    ): FinanceScope {
        val accommodation = accommodations.read(accommodationId)
        if (write && !accommodation.native) {
            conflict("Finance writes run only when StayFlow is the accommodation's PMS", "FINANCE_PMS_MODE_EXTERNAL")
        }
        return FinanceScope(accommodation, actor, clock.instant())
    }
}
