package com.diid.stayflow.authentication.adapter.inbound.web.mapper

import com.diid.stayflow.authentication.adapter.inbound.web.request.ChallengeRequest
import com.diid.stayflow.authentication.adapter.inbound.web.request.ForgotPasswordRequest
import com.diid.stayflow.authentication.adapter.inbound.web.request.RequestOtpRequest
import com.diid.stayflow.authentication.adapter.inbound.web.request.ResetPasswordRequest
import com.diid.stayflow.authentication.adapter.inbound.web.request.TokenRequest
import com.diid.stayflow.authentication.adapter.inbound.web.response.IdentityChallengeResponse
import com.diid.stayflow.authentication.adapter.inbound.web.response.IdentityResponse
import com.diid.stayflow.authentication.adapter.inbound.web.response.IdentitySignInResponse
import com.diid.stayflow.authentication.adapter.inbound.web.response.IdentityTokenResponse
import com.diid.stayflow.authentication.application.command.ForgotPasswordCommand
import com.diid.stayflow.authentication.application.command.RefreshIdentityCommand
import com.diid.stayflow.authentication.application.command.RequestOtpCommand
import com.diid.stayflow.authentication.application.command.ResetPasswordCommand
import com.diid.stayflow.authentication.application.command.SignOutCommand
import com.diid.stayflow.authentication.application.command.VerifyOtpCommand
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.application.result.ChallengeResult
import com.diid.stayflow.authentication.application.result.SignInResult
import com.diid.stayflow.authentication.application.result.TokenResult
import java.time.Clock
import java.time.Instant

/** Maps HTTP data to commands and results to responses; it performs no access checks or database work. */
class IdentityWebMapper(
    private val clock: Clock,
) {
    fun toCommand(
        request: RequestOtpRequest,
        viaAdminNetwork: Boolean,
    ) = RequestOtpCommand(request.email, request.password, request.accommodationId, request.type, viaAdminNetwork)

    fun toCommand(
        request: ChallengeRequest,
        viaAdminNetwork: Boolean,
    ) = VerifyOtpCommand(request.challengeId, request.code, viaAdminNetwork)

    fun toCommand(
        request: ForgotPasswordRequest,
        viaAdminNetwork: Boolean,
    ) = ForgotPasswordCommand(request.email, request.accommodationId, request.type, viaAdminNetwork)

    fun toCommand(
        request: ResetPasswordRequest,
        viaAdminNetwork: Boolean,
    ) = ResetPasswordCommand(request.challengeId, request.code, request.password, viaAdminNetwork)

    fun toRefreshCommand(
        request: TokenRequest,
        viaAdminNetwork: Boolean,
    ) = RefreshIdentityCommand(request.token, viaAdminNetwork)

    fun toSignOutCommand(authorization: String) = SignOutCommand(authorization.removePrefix("Bearer "))

    fun toResponse(result: TokenResult) =
        IdentityTokenResponse(
            result.accessToken,
            result.refreshToken,
            result.expiresAt,
            result.tokenType,
            serverTime = clock.instant(),
        )

    fun toResponse(result: SignInResult): IdentitySignInResponse =
        when (result) {
            is SignInResult.Authenticated -> {
                result.tokens.let {
                    IdentitySignInResponse(
                        "AUTHENTICATED",
                        it.accessToken,
                        it.refreshToken,
                        it.expiresAt,
                        it.tokenType,
                        serverTime = clock.instant(),
                    )
                }
            }
        }

    fun toResponse(result: ChallengeResult) = IdentityChallengeResponse(result.challengeId)

    fun toResponse(
        result: AuthenticatedIdentityResult,
        signedInAt: Instant? = null,
    ) = IdentityResponse(
        result.type,
        result.id,
        result.accommodationId,
        result.email,
        result.name,
        result.phone,
        result.roleCodes,
        result.permissionCodes,
        result.accommodationName,
        result.roomCode,
        result.nativePms,
        signedInAt,
    )
}
