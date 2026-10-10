package com.diid.stayflow.authentication.application.port.inbound

interface UserOnboardingUseCase {
    fun seen(platform: String): Boolean

    fun finish(
        platform: String,
        outcome: String,
    )
}
