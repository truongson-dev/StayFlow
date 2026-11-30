package com.diid.stayflow.agency.application.port.inbound

/** Internal Property/Support hooks, inside their transaction. Lock member before locking client resources. */
interface AgencyClientLifecycleUseCase {
    fun lockMember(
        accountId: String,
        organizationId: String,
    )

    fun acquired(
        kind: String,
        targetId: String,
        accountId: String,
        organizationId: String,
    )

    /** Caller owns the locked resource and has already authorized its release. */
    fun released(
        kind: String,
        targetId: String,
    )
}
