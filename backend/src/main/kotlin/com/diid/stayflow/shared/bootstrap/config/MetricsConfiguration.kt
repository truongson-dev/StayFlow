package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.shared.infrastructure.metrics.ActivityActor
import com.diid.stayflow.shared.infrastructure.metrics.ClientErrorRateLimiter
import com.diid.stayflow.shared.infrastructure.metrics.ClientTagObservationConvention
import com.diid.stayflow.shared.infrastructure.metrics.ExceptionCountingObservationHandler
import com.diid.stayflow.shared.infrastructure.metrics.MetricsSnapshotScheduler
import com.diid.stayflow.shared.infrastructure.metrics.MetricsSnapshotSource
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import com.diid.stayflow.shared.infrastructure.metrics.RequestActivity
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.micrometer.metrics.autoconfigure.MeterRegistryCustomizer
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.server.observation.ServerRequestObservationConvention
import java.time.Clock

/**
 * Wires the metrics contract once: the tags every series carries, the counters business flows increment, the request
 * activity gauges and the client-error telemetry endpoint. The contexts record through their own outbound adapters and
 * gauge binders; nothing here knows a business rule. Metrics are operational, so they read the system clock, not the
 * application clock a staging instance may replay history on.
 */
@Configuration(proxyBeanMethods = false)
class MetricsConfiguration {
    /** Every series says which service and which blue/green color produced it; `STAYFLOW_COLOR` other than blue or green is `none`. */
    @Bean fun commonMetricTags(
        @Value("\${STAYFLOW_COLOR:}") color: String,
    ): MeterRegistryCustomizer<MeterRegistry> {
        val tag = color.trim().lowercase().takeIf { it in COLORS } ?: NO_COLOR
        return MeterRegistryCustomizer { it.config().commonTags("application", "stayflow", "color", tag) }
    }

    /** `http.server.requests` with the extra `client` tag; Spring Boot picks this convention up for its request filter. */
    @Bean fun clientTagObservationConvention(): ServerRequestObservationConvention = ClientTagObservationConvention()

    @Bean fun operationalMetrics(registry: MeterRegistry) = OperationalMetrics(registry)

    @Bean fun exceptionCountingObservationHandler(metrics: OperationalMetrics) = ExceptionCountingObservationHandler(metrics)

    /** Fills the gauges that need the database (task and voice snapshots) once a minute, off the scrape path. */
    @Bean fun metricsSnapshotScheduler(sources: ObjectProvider<MetricsSnapshotSource>) =
        MetricsSnapshotScheduler(sources.orderedStream().toList())

    @Bean fun requestActivity(
        registry: MeterRegistry,
        accommodations: ReadAccommodationContextUseCase,
    ) = RequestActivity(registry, Clock.systemUTC()) { accommodations.execute(it)?.name }

    @Bean fun clientErrorRateLimiter(
        @Value("\${stayflow.metrics.client-errors.window-seconds}") windowSeconds: Long,
        @Value("\${stayflow.metrics.client-errors.limit}") limit: Int,
    ) = ClientErrorRateLimiter(Clock.systemUTC(), windowSeconds, limit)

    companion object {
        private val COLORS = setOf("blue", "green")
        private const val NO_COLOR = "none"

        /**
         * The role and hotel to count for an authenticated principal: the staff role (the first, alphabetically, when a
         * member holds several), or `owner`, `agency`, `admin` and `guest`. Anything else is not counted.
         */
        fun activityActor(principal: Any?): ActivityActor? {
            val identity = principal as? AuthenticatedIdentityResult ?: return null
            val role =
                when (identity.type) {
                    "STAFF" -> identity.roleCodes.minOrNull()?.lowercase() ?: "staff"
                    "OWNER" -> "owner"
                    "AGENCY" -> "agency"
                    "ADMIN" -> "admin"
                    "GUEST" -> "guest"
                    else -> return null
                }
            return ActivityActor("${identity.type}:${identity.id}", role, identity.accommodationId)
        }
    }
}
