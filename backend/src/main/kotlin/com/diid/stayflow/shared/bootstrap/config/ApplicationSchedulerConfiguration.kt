package com.diid.stayflow.shared.bootstrap.config
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler

/**
 * The one place that enables `@Scheduled` for the application.
 *
 * Unqualified jobs (Staff shift expiry, Task SLA and holder release, Booking jobs, check-out finalize and occupancy
 * activation, Guest purge and handoff heartbeat, Communication stream heartbeat, and the read-only refresh of the metrics snapshots) share [taskScheduler]. They are
 * bounded database batches and in-memory heartbeats, so a few threads keep one slow batch from holding back the
 * others while the scheduler takes at most [DEFAULT_POOL_SIZE] of the shared JDBC connections. A context whose jobs
 * wait on an external system owns its scheduler in its `infrastructure/config` and names it on
 * `@Scheduled(scheduler = ...)`: Einvoice (MISA), Notification (FCM), Communication (LiveKit) and Analytic (DiFlow).
 */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
class ApplicationSchedulerConfiguration {
    @Bean(name = ["taskScheduler"])
    fun taskScheduler() =
        ThreadPoolTaskScheduler().apply {
            poolSize = DEFAULT_POOL_SIZE
            setThreadNamePrefix("application-scheduled-")
        }

    companion object {
        const val DEFAULT_POOL_SIZE = 4
    }
}
