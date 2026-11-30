package com.diid.stayflow.staff.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.command.ActionVerificationScope
import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.staff.application.port.outbound.StaffActionVerification
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.application.port.outbound.StaffVerificationAction
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind

class AuthenticationStaffActionAdapter(
    private val request: RequestActionVerificationUseCase,
    private val consume: ConsumeActionVerificationUseCase,
) : StaffActionVerification {
    override fun request(
        actor: StaffActor,
        material: StaffVerificationAction,
    ): String =
        translate {
            request
                .execute(
                    RequestActionVerificationCommand(
                        actor.type,
                        actor.id,
                        actor.accommodationId,
                        material.binding,
                        scope = ActionVerificationScope(material.operation, material.targetId),
                    ),
                ).challengeId
        }

    override fun consume(
        actor: StaffActor,
        material: StaffVerificationAction,
        challengeId: String,
        code: String,
    ): Boolean =
        translate {
            consume
                .execute(
                    ConsumeActionVerificationCommand(
                        actor.type,
                        actor.id,
                        actor.accommodationId,
                        material.binding,
                        challengeId,
                        code,
                        scope = ActionVerificationScope(material.operation, material.targetId),
                    ),
                ).accepted
        }

    private fun <T> translate(block: () -> T): T =
        try {
            block()
        } catch (e: ActionVerificationException) {
            val kind =
                when (e.code) {
                    "OTP_COOLDOWN" -> StaffFailureKind.COOLDOWN
                    "AUTHENTICATION_UNAVAILABLE" -> StaffFailureKind.UNAVAILABLE
                    "AUTHENTICATION_FAILED" -> StaffFailureKind.UNAUTHENTICATED
                    else -> StaffFailureKind.INVALID_INPUT
                }
            // A cooldown is not a failed verification: the client waits retryAfterSeconds and asks for a new code.
            if (kind == StaffFailureKind.COOLDOWN) {
                throw StaffFailure(
                    "STAFF_VERIFICATION_COOLDOWN",
                    kind,
                    "Action verification code was requested too recently",
                    retryAfterSeconds = e.retryAfterSeconds,
                )
            }
            throw StaffFailure("STAFF_VERIFICATION_FAILED", kind, "Action verification failed")
        }
}
