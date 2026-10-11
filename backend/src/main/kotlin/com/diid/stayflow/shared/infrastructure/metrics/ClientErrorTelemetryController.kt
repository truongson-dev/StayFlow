package com.diid.stayflow.shared.infrastructure.metrics

import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** What a frontend reports about a failure of its own: the kind only. Anything else in the body is ignored, never read. */
data class ClientErrorReport(
    val kind: String? = null,
)

private data class TelemetryFailure(
    val code: String,
    val message: String,
)

/**
 * `POST /api/telemetry/client-errors`: the frontends tell the backend that they hit an error, so Grafana can show their
 * health next to the server's. It only counts (`stayflow_client_errors_total{client, kind}`); it stores nothing, logs
 * nothing and takes no free text, so a report can never carry personal data. It is public on purpose, because an app
 * that failed to sign in or to start must still be able to report: a signed-in caller is accepted as is, an anonymous one
 * must name a known app in `X-StayFlow-Client`. The request is checked first and only a valid report spends budget: a
 * signed-in caller is limited per principal, an anonymous one per address. A token that no longer verifies does not
 * reject the report (see `IdentityAccessTokenFilter`), it makes the caller anonymous.
 */
@RestController
@RequestMapping("/api/telemetry")
class ClientErrorTelemetryController(
    private val metrics: OperationalMetrics,
    private val limiter: ClientErrorRateLimiter,
) {
    @PostMapping("/client-errors")
    fun report(
        @RequestBody report: ClientErrorReport,
        request: HttpServletRequest,
    ): ResponseEntity<Any> {
        val actor = request.getAttribute(RequestActivityFilter.ACTOR_ATTRIBUTE) as? ActivityActor
        val header = request.getHeader(ClientApp.HEADER)
        if (actor == null && ClientApp.known(header) == null) {
            return failure(HttpStatus.FORBIDDEN, "TELEMETRY_CLIENT_REQUIRED", "Name the reporting app in the client header")
        }
        val kind = ClientErrorKind.of(report.kind) ?: return failure(HttpStatus.BAD_REQUEST, "TELEMETRY_KIND_INVALID", "Unknown error kind")
        limiter.retryAfterSeconds(if (actor != null) "principal:${actor.key}" else "address:${address(request)}")?.let { wait ->
            return ResponseEntity
                .status(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", wait.toString())
                .contentType(MediaType.APPLICATION_JSON)
                .body(TelemetryFailure("TELEMETRY_RATE_LIMITED", "Too many reports; try again later"))
        }
        metrics.clientError(ClientApp.of(header), kind)
        return ResponseEntity.noContent().build()
    }

    /** Behind the edge the socket address is the proxy's, so its `X-Real-IP` (the visitor, see room.diid.vn.conf) names the caller. */
    private fun address(request: HttpServletRequest): String =
        request.getHeader("X-Real-IP")?.trim()?.takeIf { it.isNotEmpty() && it.length <= MAX_ADDRESS_LENGTH }
            ?: request.remoteAddr.orEmpty()

    private fun failure(
        status: HttpStatus,
        code: String,
        message: String,
    ): ResponseEntity<Any> = ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(TelemetryFailure(code, message))

    private companion object {
        const val MAX_ADDRESS_LENGTH = 64
    }
}
