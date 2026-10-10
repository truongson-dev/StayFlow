package com.diid.stayflow.authentication.adapter.inbound.web.security

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletRequestWrapper
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.util.matcher.RequestMatcher
import org.springframework.web.filter.OncePerRequestFilter
import java.util.Collections
import java.util.Enumeration

/**
 * Creates an application principal after the use case verifies the token and current database state.
 * Claims alone are insufficient: revoked sessions, inactive accounts and expired stays must fail the next check.
 *
 * A request that [anonymousWhenRejected] matches is a public route whose caller may carry a stale token (a signed-out
 * or expired session reporting its own failure): a token that does not verify there is ignored and the request goes on
 * anonymous, instead of being answered 401 and lost. Every other route still answers 401.
 */
class IdentityAccessTokenFilter(
    private val authenticate: AuthenticateAccessUseCase,
    private val anonymousWhenRejected: RequestMatcher = RequestMatcher { false },
) : OncePerRequestFilter() {
    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val header = request.getHeader("Authorization")
        if (header != null) {
            // RFC 7235: the auth scheme is case-insensitive.
            if (!header.regionMatches(0, BEARER, 0, BEARER.length, ignoreCase = true)) {
                if (anonymousWhenRejected.matches(request)) return chain.doFilter(request, response)
                unauthorized(response)
                return
            }
            val token = header.substring(BEARER.length)
            try {
                val identity = authenticate.execute(AuthenticateAccessQuery(token, AdminNetworkFilter.viaAdminNetwork(request)))
                SecurityContextHolder.getContext().authentication = UsernamePasswordAuthenticationToken(identity, null, emptyList())
            } catch (failure: IdentityAuthenticationException) {
                if (anonymousWhenRejected.matches(request)) return chain.doFilter(request, response)
                unauthorized(response, failure.code.takeIf { it == IdentityAuthenticationException.STAY_ENDED })
                return
            }
            if (!header.startsWith(BEARER)) {
                chain.doFilter(CanonicalBearerRequest(request, BEARER + token), response)
                return
            }
        }
        chain.doFilter(request, response)
    }

    /** Hands adapters that read the token again (streams, sign-out) the canonical `Bearer ` spelling. */
    private class CanonicalBearerRequest(
        request: HttpServletRequest,
        private val authorization: String,
    ) : HttpServletRequestWrapper(request) {
        override fun getHeader(name: String): String? =
            if (name.equals("Authorization", ignoreCase = true)) authorization else super.getHeader(name)

        override fun getHeaders(name: String): Enumeration<String> =
            if (name.equals("Authorization", ignoreCase = true)) Collections.enumeration(listOf(authorization)) else super.getHeaders(name)
    }

    companion object {
        private const val BEARER = "Bearer "

        /**
         * Every rejected token is `AUTHENTICATION_FAILED`, except a verified Guest token of an ended stay
         * ([IdentityAuthenticationException.STAY_ENDED]), so the guest app can say the stay is over (R6-web-22).
         */
        fun unauthorized(
            response: HttpServletResponse,
            code: String? = null,
        ) {
            response.status = 401
            response.contentType = "application/json"
            if (code == IdentityAuthenticationException.STAY_ENDED) {
                response.writer.write("{\"code\":\"$code\",\"message\":\"The stay has ended\"}")
            } else {
                response.writer.write("{\"code\":\"AUTHENTICATION_FAILED\",\"message\":\"Authentication failed\"}")
            }
        }
    }
}
