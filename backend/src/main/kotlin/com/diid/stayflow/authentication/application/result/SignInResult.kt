package com.diid.stayflow.authentication.application.result

sealed interface SignInResult {
    data class Authenticated(
        val tokens: TokenResult,
    ) : SignInResult
}
