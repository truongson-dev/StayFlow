package com.diid.stayflow.authentication.domain.model

/** Stable cooldown/replacement boundary. Mutable payload and credentials belong in the action binding, never here. */
data class VerificationScope private constructor(
    val operation: String,
    val targetId: String,
) {
    init {
        if (operation == "account") {
            require(targetId.isEmpty()) { "Account scope has no business target" }
        } else {
            require(operation.matches(Regex("[a-z][a-z0-9._-]{0,159}"))) { "A namespaced operation is required" }
            require(targetId.isNotBlank() && targetId.length <= 512) { "A stable target is required" }
        }
    }

    fun requirePurpose(purpose: ChallengePurpose) {
        require((purpose == ChallengePurpose.ACTION_VERIFICATION) == (this != Account)) {
            "Action verification requires an action scope; account verification requires the account scope"
        }
    }

    companion object {
        val Account = VerificationScope("account", "")

        fun action(
            operation: String,
            targetId: String,
        ): VerificationScope {
            require(operation != "account") { "Action scope cannot use the account operation" }
            return VerificationScope(operation, targetId)
        }

        internal fun restore(
            operation: String,
            targetId: String,
        ): VerificationScope = VerificationScope(operation, targetId)
    }
}
