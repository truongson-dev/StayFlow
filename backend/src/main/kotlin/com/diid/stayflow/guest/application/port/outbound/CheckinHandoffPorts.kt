package com.diid.stayflow.guest.application.port.outbound

import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.result.CheckinHandoffResult

fun interface GuestStreamIdentity {
    fun authenticate(token: String): GuestActor
}

interface CheckinHandoffSink {
    fun send(event: CheckinHandoffResult)

    fun pulse(ready: Boolean)

    fun close()

    /** Invoke immediately if the connection is already closed. */
    fun onClose(action: () -> Unit)
}

interface CheckinHandoffConnections {
    fun register(
        accommodationId: String,
        actor: GuestActor,
        sink: CheckinHandoffSink,
    )

    /** Returns the number of live, authorized connections which accepted the event. */
    fun publish(
        accommodationId: String,
        actor: GuestActor,
        event: CheckinHandoffResult,
    ): Int

    fun pulse()
}
