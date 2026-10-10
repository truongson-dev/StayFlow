package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.port.inbound.EnqueueGuestWebPushUseCase
import com.diid.stayflow.notification.application.port.inbound.RevokeGuestWebPushSessionUseCase
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSettings
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.domain.model.GuestWebPushDelivery
import com.diid.stayflow.notification.domain.port.outbound.GuestWebPushRepository
import java.time.Clock
import java.util.UUID

class EnqueueGuestWebPushService(
    private val repository: GuestWebPushRepository,
    private val work: NotificationUnitOfWork,
    private val settings: GuestWebPushSettings,
    private val clock: Clock,
) : EnqueueGuestWebPushUseCase {
    override fun execute(
        accommodationId: String,
        reservationId: String,
        channelId: String,
        messageId: String,
    ) {
        if (!settings.enabled) return
        work.execute {
            val now = clock.instant()
            repository.devices(accommodationId, reservationId).forEach { candidate ->
                val device = repository.device(candidate.sessionId, true)
                if (device != null && device.accommodationId == accommodationId && device.reservationId == reservationId) {
                    repository.enqueue(
                        GuestWebPushDelivery(
                            UUID.randomUUID().toString(),
                            device.sessionId,
                            accommodationId,
                            reservationId,
                            channelId,
                            messageId,
                            now,
                            now.plusSeconds(10),
                            now.plusSeconds(300),
                        ),
                    )
                }
            }
        }
    }
}

/** Separate bean keeps Authentication's synchronous revoke path independent of Authentication read ports. */
class RevokeGuestWebPushSessionService(
    private val repository: GuestWebPushRepository,
    private val work: NotificationUnitOfWork,
) : RevokeGuestWebPushSessionUseCase {
    override fun execute(sessionId: String) = work.execute { repository.removeDevice(sessionId) }
}
