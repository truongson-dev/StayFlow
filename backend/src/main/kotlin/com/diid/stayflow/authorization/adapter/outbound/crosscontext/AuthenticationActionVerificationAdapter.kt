package com.diid.stayflow.authorization.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.command.ActionVerificationScope
import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRevokePermissionsVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRevokePermissionsUseCase
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.authorization.application.port.outbound.ActionChallengeResult
import com.diid.stayflow.authorization.application.port.outbound.ActionProof
import com.diid.stayflow.authorization.application.port.outbound.ActionVerification
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationFailure
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationFailureKind
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationResult
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationVerificationAction
import com.diid.stayflow.authorization.domain.model.AuthorizationActor

class AuthenticationActionVerificationAdapter(
    private val request: RequestActionVerificationUseCase,
    private val consume: ConsumeActionVerificationUseCase,
    private val requestRevoke: RequestRevokePermissionsVerificationUseCase,
    private val verifyRevoke: VerifyRevokePermissionsUseCase,
) : ActionVerification {
    override fun request(
        actor: AuthorizationActor,
        actionDigest: AuthorizationVerificationAction,
    ): ActionChallengeResult =
        translate {
            ActionChallengeResult(
                request
                    .execute(
                        RequestActionVerificationCommand(
                            actor.type.name,
                            actor.id,
                            actor.accommodationId,
                            actionDigest.binding,
                            scope = ActionVerificationScope(actionDigest.operation, actionDigest.targetId),
                        ),
                    ).challengeId,
            )
        }

    override fun consume(
        actor: AuthorizationActor,
        actionDigest: AuthorizationVerificationAction,
        proof: ActionProof,
    ): ActionVerificationResult =
        translate {
            ActionVerificationResult(
                consume
                    .execute(
                        ConsumeActionVerificationCommand(
                            actor.type.name,
                            actor.id,
                            actor.accommodationId,
                            actionDigest.binding,
                            proof.challengeId,
                            proof.code,
                            scope = ActionVerificationScope(actionDigest.operation, actionDigest.targetId),
                        ),
                    ).accepted,
            )
        }

    override fun requestRevoke(
        actor: AuthorizationActor,
        actionDigest: AuthorizationVerificationAction,
    ): ActionChallengeResult =
        translate {
            ActionChallengeResult(
                requestRevoke
                    .execute(
                        RequestActionVerificationCommand(
                            actor.type.name,
                            actor.id,
                            actor.accommodationId,
                            actionDigest.binding,
                            scope = ActionVerificationScope(actionDigest.operation, actionDigest.targetId),
                        ),
                    ).challengeId,
            )
        }

    override fun verifyRevoke(
        actor: AuthorizationActor,
        actionDigest: AuthorizationVerificationAction,
        proof: ActionProof?,
    ): ActionVerificationResult =
        translate {
            val result =
                verifyRevoke.execute(
                    ConsumeActionVerificationCommand(
                        actor.type.name,
                        actor.id,
                        actor.accommodationId,
                        actionDigest.binding,
                        proof?.challengeId.orEmpty(),
                        proof?.code.orEmpty(),
                        scope = ActionVerificationScope(actionDigest.operation, actionDigest.targetId),
                    ),
                )
            ActionVerificationResult(result.accepted, if (proof == null) "ACTION_VERIFICATION_REQUIRED" else "ACTION_VERIFICATION_FAILED")
        }

    private fun <T> translate(block: () -> T): T =
        try {
            block()
        } catch (failure: ActionVerificationException) {
            val (code, kind) =
                when {
                    failure.code == "OTP_COOLDOWN" -> {
                        "ACTION_VERIFICATION_COOLDOWN" to ActionVerificationFailureKind.COOLDOWN
                    }

                    failure.code == "AUTHENTICATION_UNAVAILABLE" -> {
                        "ACTION_VERIFICATION_UNAVAILABLE" to
                            ActionVerificationFailureKind.UNAVAILABLE
                    }

                    failure.code.startsWith("INVALID_") -> {
                        "INVALID_ACTION_VERIFICATION" to ActionVerificationFailureKind.INVALID_INPUT
                    }

                    else -> {
                        "ACTION_VERIFICATION_UNAUTHENTICATED" to ActionVerificationFailureKind.UNAUTHENTICATED
                    }
                }
            throw ActionVerificationFailure(
                code,
                kind,
                if (kind ==
                    ActionVerificationFailureKind.COOLDOWN
                ) {
                    failure.retryAfterSeconds
                } else {
                    null
                },
            )
        }
}
