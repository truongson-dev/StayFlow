package com.diid.stayflow.authentication.adapter.inbound.web.security

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher
import org.springframework.web.filter.OncePerRequestFilter

/**
 * Records on the request whether it came through the private admin network ([ATTRIBUTE]), for the Bearer filter and the
 * controllers to hand to their use cases. Routes in [adminOnlyPaths] belong to the Admin console only: the public side
 * does not serve them at all and answers 404 before any token is looked at, so no public caller reaches their handlers.
 */
class AdminNetworkFilter(
    private val marker: AdminNetworkMarker,
    adminOnlyPaths: List<String>,
) : OncePerRequestFilter() {
    private val adminOnly = adminOnlyPaths.map { PathPatternRequestMatcher.withDefaults().matcher(it) }

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val viaAdminNetwork = marker.admits(request)
        request.setAttribute(ATTRIBUTE, viaAdminNetwork)
        if (!viaAdminNetwork && adminOnly.any { it.matches(request) }) {
            response.status = 404
            response.contentType = "application/json"
            response.writer.write("{\"code\":\"NOT_FOUND\",\"message\":\"No API route matches the request\"}")
            return
        }
        chain.doFilter(request, response)
    }

    companion object {
        const val ATTRIBUTE = "com.diid.stayflow.authentication.viaAdminNetwork"

        /** A request this filter did not see is not from the admin network. */
        fun viaAdminNetwork(request: HttpServletRequest): Boolean = request.getAttribute(ATTRIBUTE) == true
    }
}
