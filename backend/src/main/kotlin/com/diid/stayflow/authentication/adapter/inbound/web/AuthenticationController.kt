package com.diid.stayflow.authentication.adapter.inbound.web

import com.diid.stayflow.authentication.adapter.inbound.web.mapper.IdentityWebMapper
import com.diid.stayflow.authentication.adapter.inbound.web.request.ChallengeRequest
import com.diid.stayflow.authentication.adapter.inbound.web.request.ForgotPasswordRequest
import com.diid.stayflow.authentication.adapter.inbound.web.request.RequestOtpRequest
import com.diid.stayflow.authentication.adapter.inbound.web.request.ResetPasswordRequest
import com.diid.stayflow.authentication.adapter.inbound.web.request.TokenRequest
import com.diid.stayflow.authentication.adapter.inbound.web.security.AdminNetworkFilter
import com.diid.stayflow.authentication.application.port.inbound.ForgotPasswordUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadSignInTimeUseCase
import com.diid.stayflow.authentication.application.port.inbound.RefreshIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestOtpUseCase
import com.diid.stayflow.authentication.application.port.inbound.ResetPasswordUseCase
import com.diid.stayflow.authentication.application.port.inbound.SignOutUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyOtpUseCase
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestAttribute
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/**
 * Defines the authentication HTTP endpoints and their request/response mapping.
 * Each operation maps input into its own use case; /me exposes an application result without stored secrets.
 * Operations that sign in or renew an account hand the admin-network origin of the request to their use case; a request
 * the origin filter never saw counts as coming from outside.
 */
@RestController
class AuthenticationController(
    private val requestOtp: RequestOtpUseCase,
    private val verifyOtp: VerifyOtpUseCase,
    private val forgot: ForgotPasswordUseCase,
    private val reset: ResetPasswordUseCase,
    private val refresh: RefreshIdentityUseCase,
    private val signOut: SignOutUseCase,
    private val signInTime: ReadSignInTimeUseCase,
    private val identityMapper: IdentityWebMapper,
) {
    @PostMapping("/api/authentication/otp/request", "/api/authentication/email-verification/request")
    fun requestOtp(
        @Valid @RequestBody request: RequestOtpRequest,
        @RequestAttribute(AdminNetworkFilter.ATTRIBUTE, required = false) adminNetwork: Boolean?,
    ) = identityMapper.toResponse(requestOtp.execute(identityMapper.toCommand(request, adminNetwork == true)))

    @PostMapping("/api/authentication/otp/verify", "/api/authentication/email-verification/verify")
    fun verifyOtp(
        @Valid @RequestBody request: ChallengeRequest,
        @RequestAttribute(AdminNetworkFilter.ATTRIBUTE, required = false) adminNetwork: Boolean?,
    ) = identityMapper.toResponse(verifyOtp.execute(identityMapper.toCommand(request, adminNetwork == true)))

    @PostMapping("/api/authentication/forgot-password")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun forgot(
        @Valid @RequestBody request: ForgotPasswordRequest,
        @RequestAttribute(AdminNetworkFilter.ATTRIBUTE, required = false) adminNetwork: Boolean?,
    ) = identityMapper.toResponse(forgot.execute(identityMapper.toCommand(request, adminNetwork == true)))

    @PostMapping("/api/authentication/reset-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun reset(
        @Valid @RequestBody request: ResetPasswordRequest,
        @RequestAttribute(AdminNetworkFilter.ATTRIBUTE, required = false) adminNetwork: Boolean?,
    ) {
        reset.execute(identityMapper.toCommand(request, adminNetwork == true))
    }

    @PostMapping("/api/authentication/refresh")
    fun refresh(
        @Valid @RequestBody request: TokenRequest,
        @RequestAttribute(AdminNetworkFilter.ATTRIBUTE, required = false) adminNetwork: Boolean?,
    ) = identityMapper.toResponse(refresh.execute(identityMapper.toRefreshCommand(request, adminNetwork == true)))

    @GetMapping("/api/authentication/me")
    fun me(
        @AuthenticationPrincipal identity: AuthenticatedIdentityResult,
    ) = identityMapper.toResponse(identity, identity.sessionId?.let(signInTime::execute))

    @PostMapping("/api/authentication/sign-out")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun signOut(
        @RequestHeader("Authorization") authorization: String,
    ) {
        signOut.execute(identityMapper.toSignOutCommand(authorization))
    }
}
