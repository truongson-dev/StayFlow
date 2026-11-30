package com.diid.stayflow.guest.application.port.inbound

/** Scheduled retention job: expires unused groups and purges due identity payloads. */
interface PurgeGuestIdentitiesUseCase {
    /** Returns the number of identities purged. */
    fun execute(): Int

    /** Unpurged identities whose purge time has passed; reported when a run fails. */
    fun overdue(): Long
}
