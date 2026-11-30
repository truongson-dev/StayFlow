package com.diid.stayflow.shared.infrastructure.metrics

import jakarta.servlet.AsyncEvent
import jakarta.servlet.AsyncListener
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.web.filter.OncePerRequestFilter

/**
 * Feeds [RequestActivity] from the authenticated requests of the API security chain. It sits after the authentication
 * filters, so the principal is already proven; [actorOf] turns that principal into the role and hotel to count (the
 * mapping needs the Authentication types, which this technical package must not depend on). Anonymous requests are not
 * counted. The proven actor is also left on the request ([ACTOR_ATTRIBUTE]). A request that outlives the filter, such as an SSE stream, keeps its principal online until it completes.
 */
class RequestActivityFilter(
    private val activity: RequestActivity,
    private val actorOf: (Any?) -> ActivityActor?,
) : OncePerRequestFilter() {
    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val actor =
            try {
                actorOf(SecurityContextHolder.getContext().authentication?.principal)
            } catch (_: RuntimeException) {
                null
            }
        if (actor != null) {
            request.setAttribute(ACTOR_ATTRIBUTE, actor)
            activity.record(actor)
        }
        chain.doFilter(request, response)
        if (actor != null && request.isAsyncStarted) holdUntilComplete(request, actor)
    }

    private fun holdUntilComplete(
        request: HttpServletRequest,
        actor: ActivityActor,
    ) {
        val release = activity.hold(actor)
        try {
            request.asyncContext.addListener(
                object : AsyncListener {
                    override fun onComplete(event: AsyncEvent) = release()

                    override fun onTimeout(event: AsyncEvent) = release()

                    override fun onError(event: AsyncEvent) = release()

                    override fun onStartAsync(event: AsyncEvent) = Unit
                },
            )
        } catch (_: IllegalStateException) {
            release() // The stream already finished.
        }
    }

    companion object {
        /** The proven [ActivityActor] of the request, for handlers that budget or count per caller (client-error telemetry). */
        const val ACTOR_ATTRIBUTE = "com.diid.stayflow.metrics.actor"
    }
}
