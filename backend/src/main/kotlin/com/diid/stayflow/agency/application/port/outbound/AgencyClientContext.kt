package com.diid.stayflow.agency.application.port.outbound

import com.diid.stayflow.agency.domain.model.AgencyClientKind

data class AgencyClientContext(
    val organizationId: String?,
    val assignable: Boolean,
)

fun interface ReadAgencyClientContext {
    fun read(
        kind: AgencyClientKind,
        id: String,
        lock: Boolean,
    ): AgencyClientContext?
}
