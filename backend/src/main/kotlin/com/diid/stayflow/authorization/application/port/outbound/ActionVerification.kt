package com.diid.stayflow.authorization.application.port.outbound

import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import java.time.Instant

data class ActionProof(
    val challengeId: String,
    val code: String,
)

data class ActionChallengeResult(
    val challengeId: String,
)

data class ActionVerificationResult(
    val accepted: Boolean,
    val failureCode: String = "ACTION_VERIFICATION_FAILED",
)

/** The adapter alone knows Authentication contracts. Consumption joins the caller transaction. */
interface ActionVerification {
    fun request(
        actor: AuthorizationActor,
        actionDigest: AuthorizationVerificationAction,
    ): ActionChallengeResult

    fun requestRevoke(
        actor: AuthorizationActor,
        actionDigest: AuthorizationVerificationAction,
    ): ActionChallengeResult = request(actor, actionDigest)

    fun verifyRevoke(
        actor: AuthorizationActor,
        actionDigest: AuthorizationVerificationAction,
        proof: ActionProof?,
    ): ActionVerificationResult =
        if (proof == null) ActionVerificationResult(false, "ACTION_VERIFICATION_REQUIRED") else consume(actor, actionDigest, proof)

    fun consume(
        actor: AuthorizationActor,
        actionDigest: AuthorizationVerificationAction,
        proof: ActionProof,
    ): ActionVerificationResult
}
