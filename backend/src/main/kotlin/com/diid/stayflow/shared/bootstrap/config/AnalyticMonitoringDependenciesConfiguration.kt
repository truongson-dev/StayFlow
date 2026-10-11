package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.analytic.adapter.outbound.crosscontext.ConfigurationAnalyticThresholdAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.PropertyAnalyticTimeZoneAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.StaffProcessWorkforceAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.StaffShiftSourceAdapter
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.TaskProcessTaskOutcomeAdapter
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.AnalyticProcessThresholds
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffDirectory
import com.diid.stayflow.analytic.application.port.outbound.ProcessTaskOutcomeReader
import com.diid.stayflow.analytic.application.port.outbound.StaffShiftSource
import com.diid.stayflow.configuration.application.port.inbound.ReadProcessMonitoringConfigurationUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadTaskSlaConfigurationUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadMonitoringStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffShiftSpansUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOutcomesUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Cross-context constructor wiring only; each consuming adapter owns contract translation. */
@Configuration(proxyBeanMethods = false)
class AnalyticMonitoringDependenciesConfiguration {
    @Bean fun analyticAccommodationTimeZone(properties: ReadAccommodationContextUseCase): AnalyticAccommodationTimeZone =
        PropertyAnalyticTimeZoneAdapter(properties)

    @Bean fun analyticProcessThresholds(
        policies: ReadProcessMonitoringConfigurationUseCase,
        sla: ReadTaskSlaConfigurationUseCase,
    ): AnalyticProcessThresholds = ConfigurationAnalyticThresholdAdapter(policies, sla)

    @Bean fun processStaffDirectory(staff: ReadMonitoringStaffUseCase): ProcessStaffDirectory = StaffProcessWorkforceAdapter(staff)

    @Bean fun staffShiftSource(spans: ReadStaffShiftSpansUseCase): StaffShiftSource = StaffShiftSourceAdapter(spans)

    @Bean fun processTaskOutcomes(outcomes: ReadTaskOutcomesUseCase): ProcessTaskOutcomeReader = TaskProcessTaskOutcomeAdapter(outcomes)
}
