package com.diid.stayflow.authorization.application.result

data class AuthorizationDecisionResult(
    val allowed: Boolean,
    val code: String? = null,
    val failureKind: String? = null,
    val params: Map<String, Any> = emptyMap(),
) {
    /** Public action prerequisites survive consumer-specific forbidden mappings. Unknown codes stay local. */
    val actionRequirementCode: String?
        get() = code?.takeIf { !allowed && it in ACTION_REQUIREMENT_CODES }

    /** The problem `params` travelling with [actionRequirementCode]; empty for any other outcome. */
    val actionRequirementParams: Map<String, Any>
        get() = if (actionRequirementCode != null) params else emptyMap()

    private companion object {
        val ACTION_REQUIREMENT_CODES =
            setOf("WORK_SHIFT_REQUIRED", "SUBSCRIPTION_FEATURE_UNAVAILABLE", "SUBSCRIPTION_REQUIRED", "SUBSCRIPTION_EXPIRED")
    }
}
