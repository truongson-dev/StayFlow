package com.diid.stayflow.shared.infrastructure.metrics

import io.micrometer.observation.Observation
import io.micrometer.observation.ObservationHandler
import org.springframework.http.server.observation.ServerRequestObservationContext
import org.springframework.web.servlet.DispatcherServlet

/**
 * Counts every API request that ended with a server error in `stayflow_exceptions_total{exception, client}`, by the simple
 * class name of the exception behind it (`none` when a handler answered 5xx without one). The exception is the one the
 * observation recorded, or else the one Spring MVC parked on the request when an exception handler turned it into a
 * response, which is how an uncaught failure reaches the shared 500 envelope. Client errors (4xx) are not failures of
 * the system and are not counted.
 */
class ExceptionCountingObservationHandler(
    private val metrics: OperationalMetrics,
) : ObservationHandler<ServerRequestObservationContext> {
    override fun supportsContext(context: Observation.Context) = context is ServerRequestObservationContext

    override fun onStop(context: ServerRequestObservationContext) {
        val status = context.response?.status ?: return
        if (status < SERVER_ERROR) return
        val failure = context.error ?: context.carrier?.getAttribute(DispatcherServlet.EXCEPTION_ATTRIBUTE) as? Throwable
        metrics.exception(
            failure?.javaClass?.simpleName?.takeIf {
                it.isNotEmpty()
            } ?: NONE,
            ClientApp.of(context.carrier?.getHeader(ClientApp.HEADER)),
        )
    }

    private companion object {
        const val SERVER_ERROR = 500
        const val NONE = "none"
    }
}
