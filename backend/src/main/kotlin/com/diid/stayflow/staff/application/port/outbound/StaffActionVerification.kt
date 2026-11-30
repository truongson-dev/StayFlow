package com.diid.stayflow.staff.application.port.outbound

interface StaffActionVerification {
    fun request(
        actor: StaffActor,
        material: StaffVerificationAction,
    ): String

    fun consume(
        actor: StaffActor,
        material: StaffVerificationAction,
        challengeId: String,
        code: String,
    ): Boolean
}
