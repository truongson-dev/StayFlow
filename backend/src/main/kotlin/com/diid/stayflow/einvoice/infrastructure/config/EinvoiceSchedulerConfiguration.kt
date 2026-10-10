package com.diid.stayflow.einvoice.infrastructure.config

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler

/**
 * The reconcile job calls MISA over HTTP (15 s timeouts) and may wait up to 30 s for a serial's provider lock, so it
 * runs on its own thread: a slow MISA never delays the application's scheduler (shift expiry, task SLA, purges).
 */
@Configuration(proxyBeanMethods = false)
class EinvoiceSchedulerConfiguration {
    @Bean(name = ["einvoiceRuntimeScheduler"])
    fun einvoiceRuntimeScheduler() =
        ThreadPoolTaskScheduler().apply {
            poolSize = 1
            setThreadNamePrefix("einvoice-scheduled-")
        }
}
