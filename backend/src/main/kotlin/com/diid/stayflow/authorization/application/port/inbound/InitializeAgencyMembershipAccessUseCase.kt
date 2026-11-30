package com.diid.stayflow.authorization.application.port.inbound

/** Internal, called only by Agency after a new membership is inserted in the same transaction. */
interface InitializeAgencyMembershipAccessUseCase {
    fun requirePreset(
        administratorId: String,
        role: String,
    )

    fun execute(
        administratorId: String,
        accountId: String,
    )
}
