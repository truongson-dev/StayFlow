package com.diid.stayflow.authentication.adapter.inbound.web.security

import com.diid.stayflow.authentication.application.command.GuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.web.filter.OncePerRequestFilter

/** Bearer has priority. Explicit Guest requests alone may opt into the cookie credential. */
class GuestDeviceSessionFilter(
    private val authenticate: AuthenticateGuestDeviceSessionUseCase,
    private val cookies: GuestDeviceCookiePolicy,
) : OncePerRequestFilter() {
    override fun shouldNotFilter(request: HttpServletRequest) =
        request.requestURI == GuestDeviceCookiePolicy.PATH ||
            request.getHeader("Authorization") != null || !cookies.selected(request) || cookies.token(request) == null

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        if (!cookies.allowed(request)) {
            cookies.denied(response)
            return
        }
        try {
            val identity = authenticate.execute(GuestDeviceSessionCommand(cookies.token(request), cookies.origin))
            if (request.getHeader("X-StayFlow-Guest-Stay") != identity.id) {
                cookies.denied(response)
                return
            }
            SecurityContextHolder.getContext().authentication = UsernamePasswordAuthenticationToken(identity, null, emptyList())
        } catch (failure: IdentityAuthenticationException) {
            // No Set-Cookie here: an old request's failure must never clear a newly adopted QR session.
            IdentityAccessTokenFilter.unauthorized(response, failure.code.takeIf { it == IdentityAuthenticationException.STAY_ENDED })
            response.setHeader("Cache-Control", "no-store")
            return
        }
        chain.doFilter(request, response)
    }
}
