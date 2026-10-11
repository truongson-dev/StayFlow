package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.GuestWebPushActor
import com.diid.stayflow.notification.application.command.RegisterGuestWebPushCommand
import com.diid.stayflow.notification.application.result.GuestWebPushConfigResult
import com.diid.stayflow.notification.application.result.GuestWebPushTargetResult

interface GuestWebPushUseCases {
    fun config(actor: GuestWebPushActor): GuestWebPushConfigResult

    fun register(command: RegisterGuestWebPushCommand)

    fun remove(actor: GuestWebPushActor)

    fun acknowledge(
        actor: GuestWebPushActor,
        messageIds: List<String>,
    )

    fun resolve(
        actor: GuestWebPushActor,
        id: String,
    ): GuestWebPushTargetResult
}

fun interface RevokeGuestWebPushSessionUseCase {
    fun execute(sessionId: String)
}

fun interface EnqueueGuestWebPushUseCase {
    fun execute(
        accommodationId: String,
        reservationId: String,
        channelId: String,
        messageId: String,
    )
}

fun interface DispatchGuestWebPushUseCase {
    fun execute()
}
