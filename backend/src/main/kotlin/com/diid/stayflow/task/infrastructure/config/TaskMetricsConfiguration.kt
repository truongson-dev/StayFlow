package com.diid.stayflow.task.infrastructure.config

import com.diid.stayflow.shared.infrastructure.metrics.MetricsQueries
import com.diid.stayflow.task.adapter.outbound.metrics.TaskMetrics
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class TaskMetricsConfiguration {
    @Bean fun taskMetrics(jdbc: JdbcTemplate) = TaskMetrics(MetricsQueries.bounded(jdbc))
}
