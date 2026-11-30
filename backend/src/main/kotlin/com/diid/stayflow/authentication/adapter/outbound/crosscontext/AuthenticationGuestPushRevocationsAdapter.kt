package com.diid.stayflow.authentication.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.outbound.GuestDeviceSessionRevocations
import com.diid.stayflow.notification.application.port.inbound.RevokeGuestWebPushSessionUseCase

class AuthenticationGuestPushRevocationsAdapter(
    private val revoke: RevokeGuestWebPushSessionUseCase,
) : GuestDeviceSessionRevocations {
    override fun revoke(sessionId: String) = revoke.execute(sessionId)
}
