package com.diid.stayflow.notification.adapter.inbound.web

import com.diid.stayflow.notification.adapter.inbound.web.request.GuestWebPushAcknowledgementsRequest
import com.diid.stayflow.notification.adapter.inbound.web.request.GuestWebPushSubscriptionRequest
import com.diid.stayflow.notification.adapter.inbound.web.response.GuestWebPushConfigResponse
import com.diid.stayflow.notification.adapter.inbound.web.response.GuestWebPushTargetResponse
import com.diid.stayflow.notification.application.command.RegisterGuestWebPushCommand
import com.diid.stayflow.notification.application.port.inbound.GuestWebPushUseCases
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushIdentity
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/notification/guest-web-push")
class GuestWebPushController(
    private val identities: GuestWebPushIdentity,
    private val push: GuestWebPushUseCases,
) {
    @GetMapping("/config")
    fun config(): GuestWebPushConfigResponse =
        push.config(identities.current()).let {
            GuestWebPushConfigResponse(it.enabled, it.applicationServerKey, it.subscribed)
        }

    @PutMapping("/subscription")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun register(
        @RequestBody body: GuestWebPushSubscriptionRequest,
    ) {
        push.register(
            RegisterGuestWebPushCommand(
                identities.current(),
                body.endpoint,
                body.keys.p256dh,
                body.keys.auth,
                body.language ?: "vi",
            ),
        )
    }

    @DeleteMapping("/subscription")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun remove() {
        push.remove(identities.current())
    }

    @PostMapping("/acknowledgements")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun acknowledge(
        @RequestBody body: GuestWebPushAcknowledgementsRequest,
    ) {
        push.acknowledge(identities.current(), body.messageIds)
    }

    @GetMapping("/notifications/{id}")
    fun resolve(
        @PathVariable id: String,
    ): GuestWebPushTargetResponse =
        push.resolve(identities.current(), id).let {
            GuestWebPushTargetResponse(it.taskId, it.checkoutReservationId, it.channelId, it.messageId)
        }
}
