package com.diid.stayflow.authentication.domain.port.outbound

import com.diid.stayflow.authentication.domain.model.GuestDeviceSession
import java.time.Instant

interface GuestDeviceSessionRepository {
    fun findByHash(
        hash: String,
        lock: Boolean = false,
    ): GuestDeviceSession?

    fun findById(id: String): GuestDeviceSession?

    fun insert(session: GuestDeviceSession)

    fun revoke(
        id: String,
        now: Instant,
    )
}
