package com.diid.stayflow.notification.adapter.inbound.web
import com.diid.stayflow.notification.adapter.inbound.web.mapper.RuntimeWebMapper
import com.diid.stayflow.notification.application.command.RegisterPushDeviceCommand
import com.diid.stayflow.notification.application.command.RevokePushDeviceCommand
import com.diid.stayflow.notification.application.port.inbound.RegisterPushDeviceUseCase
import com.diid.stayflow.notification.application.port.inbound.RevokePushDeviceUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The device token never appears in a response. Call revoke before client sign-out. */
@RestController
@RequestMapping(
    "/api/notification/accommodations/{accommodationId}/push/devices",
    "/api/communication/accommodations/{accommodationId}/push/devices",
)
class PushDeviceController(
    private val identities: NotificationIdentity,
    private val register: RegisterPushDeviceUseCase,
    private val revoke: RevokePushDeviceUseCase,
    private val mapper: RuntimeWebMapper,
) {
    /** [language] is optional: vi, en or ko. Omitted keeps the device's stored language (vi for a new device). */
    data class RegistrationRequest(
        val token: String,
        val language: String? = null,
    )

    @PutMapping("/{deviceId}")
    fun register(
        @PathVariable accommodationId: String,
        @PathVariable deviceId: String,
        @RequestBody body: RegistrationRequest,
    ) = mapper.device(
        register.execute(RegisterPushDeviceCommand(identities.current(), accommodationId, deviceId, body.token, body.language)),
    )

    @PostMapping("/{deviceId}/revoke")
    fun revoke(
        @PathVariable accommodationId: String,
        @PathVariable deviceId: String,
    ) {
        revoke.execute(RevokePushDeviceCommand(identities.current(), accommodationId, deviceId))
    }
}
