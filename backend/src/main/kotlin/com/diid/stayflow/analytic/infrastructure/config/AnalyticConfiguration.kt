package com.diid.stayflow.analytic.infrastructure.config

import com.diid.stayflow.analytic.adapter.inbound.scheduling.PostgresProcessEventListener
import com.diid.stayflow.analytic.adapter.inbound.scheduling.ProcessEventDispatchTrigger
import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessMapLayoutReader
import com.diid.stayflow.analytic.adapter.outbound.diflow.CachingProcessReportSource
import com.diid.stayflow.analytic.adapter.outbound.diflow.HttpDiflowEventPublisher
import com.diid.stayflow.analytic.adapter.outbound.diflow.HttpDiflowInsightSource
import com.diid.stayflow.analytic.adapter.outbound.diflow.HttpDiflowProcessReportSource
import com.diid.stayflow.analytic.adapter.outbound.diflow.HttpDiflowProcessStandardWriter
import com.diid.stayflow.analytic.adapter.outbound.logging.LoggingProcessEventRejections
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcBpmnProcessRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseClientStepRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseSubjectRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessLoadSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessStepLifecycleSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessWorkforceSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcStaffWorkSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.PostgresProcessEventWakeup
import com.diid.stayflow.analytic.adapter.outbound.transaction.SpringAnalyticUnitOfWork
import com.diid.stayflow.analytic.application.port.inbound.AbandonGuestCheckoutAttemptUseCase
import com.diid.stayflow.analytic.application.port.inbound.AbandonGuestServiceRequestsUseCase
import com.diid.stayflow.analytic.application.port.inbound.ApplyProcessStepsUseCase
import com.diid.stayflow.analytic.application.port.inbound.DispatchProcessEventsUseCase
import com.diid.stayflow.analytic.application.port.inbound.ListProcessMapsUseCase
import com.diid.stayflow.analytic.application.port.inbound.OpenProcessCaseUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReadBpmnProcessDefinitionUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReadProcessCasesUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReadProcessLoadUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReadProcessMapUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReadProcessReportUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReadProcessWorkforceUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReadStaffPerformanceUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReceiveBottleneckAlertUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckInProcessUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckoutInspectionProgressUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckoutProgressUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordGuestServiceRequestProgressUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordProcessStepUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordStaffTaskProgressUseCase
import com.diid.stayflow.analytic.application.port.inbound.StartGuestServiceRequestUseCase
import com.diid.stayflow.analytic.application.port.inbound.UpdateProcessStandardUseCase
import com.diid.stayflow.analytic.application.port.inbound.WatchProcessActivityUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticCaseSubjects
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticProcessThresholds
import com.diid.stayflow.analytic.application.port.outbound.AnalyticReservationAccess
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertAudience
import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertNotifier
import com.diid.stayflow.analytic.application.port.outbound.CheckoutPayments
import com.diid.stayflow.analytic.application.port.outbound.ProcessActivityListener
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishOutcome
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishResult
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublisher
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventRejections
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventWakeup
import com.diid.stayflow.analytic.application.port.outbound.ProcessGraphReader
import com.diid.stayflow.analytic.application.port.outbound.ProcessInsightSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessMapLayoutReader
import com.diid.stayflow.analytic.application.port.outbound.ProcessReportSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffDirectory
import com.diid.stayflow.analytic.application.port.outbound.ProcessStandardWriter
import com.diid.stayflow.analytic.application.port.outbound.ProcessStandardsEviction
import com.diid.stayflow.analytic.application.port.outbound.ProcessStepLifecycleSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessTaskOutcomeReader
import com.diid.stayflow.analytic.application.port.outbound.ProcessWorkforceSource
import com.diid.stayflow.analytic.application.port.outbound.StaffShiftSource
import com.diid.stayflow.analytic.application.port.outbound.StaffWorkSource
import com.diid.stayflow.analytic.application.service.AbandonGuestCheckoutAttemptService
import com.diid.stayflow.analytic.application.service.AbandonGuestServiceRequestsService
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ApplyProcessStepsService
import com.diid.stayflow.analytic.application.service.CheckoutStepPreparation
import com.diid.stayflow.analytic.application.service.DispatchProcessEventsService
import com.diid.stayflow.analytic.application.service.ListProcessMapsService
import com.diid.stayflow.analytic.application.service.OpenProcessCaseService
import com.diid.stayflow.analytic.application.service.ProcessCaseAccess
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.application.service.ProcessGraphs
import com.diid.stayflow.analytic.application.service.ReadBpmnProcessDefinitionService
import com.diid.stayflow.analytic.application.service.ReadProcessCasesService
import com.diid.stayflow.analytic.application.service.ReadProcessLoadService
import com.diid.stayflow.analytic.application.service.ReadProcessMapService
import com.diid.stayflow.analytic.application.service.ReadProcessReportService
import com.diid.stayflow.analytic.application.service.ReadProcessWorkforceService
import com.diid.stayflow.analytic.application.service.ReadStaffPerformanceService
import com.diid.stayflow.analytic.application.service.ReceiveBottleneckAlertService
import com.diid.stayflow.analytic.application.service.RecordCheckInProcessService
import com.diid.stayflow.analytic.application.service.RecordCheckoutInspectionProgressService
import com.diid.stayflow.analytic.application.service.RecordCheckoutProgressService
import com.diid.stayflow.analytic.application.service.RecordGuestServiceRequestProgressService
import com.diid.stayflow.analytic.application.service.RecordProcessStepService
import com.diid.stayflow.analytic.application.service.RecordStaffTaskProgressService
import com.diid.stayflow.analytic.application.service.StartGuestServiceRequestService
import com.diid.stayflow.analytic.application.service.UpdateProcessStandardService
import com.diid.stayflow.analytic.application.service.WatchProcessActivityService
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseClientStepRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseSubjectRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import javax.sql.DataSource

@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:analytic.properties")
class AnalyticConfiguration {
    @Bean fun analyticRuntimeScheduler() =
        ThreadPoolTaskScheduler().apply {
            poolSize = 1
            setThreadNamePrefix("analytic-scheduled-")
        }

    @Bean fun analyticUnitOfWork(manager: PlatformTransactionManager): AnalyticUnitOfWork = SpringAnalyticUnitOfWork(manager)

    @Bean fun analyticBoundary() = AnalyticBoundary()

    @Bean fun processEventRepository(
        jdbc: JdbcTemplate,
        json: ObjectMapper,
    ): ProcessEventRepository = JdbcProcessEventRepository(jdbc, json)

    @Bean fun processEventWakeup(jdbc: JdbcTemplate): ProcessEventWakeup = PostgresProcessEventWakeup(jdbc, OUTBOX_CHANNEL)

    /** Disabled dispatch never contacts DiFlow; events stay queued. No mock success. */
    @Bean fun processEventPublisher(
        @Value("\${analytic.diflow.enabled}") enabled: Boolean,
        @Value("\${analytic.diflow.base-url}") baseUrl: String,
        @Value("\${analytic.diflow.access-token}") accessToken: String,
        json: ObjectMapper,
    ): ProcessEventPublisher =
        if (enabled) {
            HttpDiflowEventPublisher(
                baseUrl,
                accessToken,
                json,
            )
        } else {
            ProcessEventPublisher { ProcessEventPublishResult(ProcessEventPublishOutcome.UNAVAILABLE) }
        }

    @Bean fun processEventRejections(): ProcessEventRejections = LoggingProcessEventRejections()

    /** Disabled DiFlow has no analysis to read: the map is served without verdicts and a live stream ends at once. */
    @Bean fun processInsightSource(
        @Value("\${analytic.diflow.enabled}") enabled: Boolean,
        @Value("\${analytic.diflow.base-url}") baseUrl: String,
        @Value("\${analytic.diflow.access-token}") accessToken: String,
        json: ObjectMapper,
    ): ProcessInsightSource =
        if (enabled) {
            HttpDiflowInsightSource(baseUrl, accessToken, json)
        } else {
            object : ProcessInsightSource {
                override val enabled = false

                override fun detection(
                    processId: String,
                    accommodationId: String,
                ) = null

                override fun activity(
                    processId: String,
                    accommodationId: String,
                ) = null

                override fun watch(
                    processId: String,
                    accommodationId: String,
                    listener: ProcessActivityListener,
                ): AutoCloseable {
                    listener.lost()
                    return AutoCloseable {}
                }
            }
        }

    @Bean fun processMapLayoutReader(): ProcessMapLayoutReader = DomProcessMapLayoutReader()

    @Bean fun bpmnProcessRepository(jdbc: JdbcTemplate): BpmnProcessRepository = JdbcBpmnProcessRepository(jdbc)

    @Bean fun processEventRecorder(
        repository: ProcessEventRepository,
        wakeup: ProcessEventWakeup,
        clock: Clock,
        @Value("\${analytic.client-source}") clientSource: String,
        @Value("\${analytic.schema-version}") schemaVersion: String,
        timeZones: AnalyticAccommodationTimeZone,
        thresholds: AnalyticProcessThresholds,
    ) = ProcessEventRecorder(repository, wakeup, clock, clientSource, schemaVersion, timeZones, thresholds)

    @Bean fun startGuestServiceRequestUseCase(
        work: AnalyticUnitOfWork,
        identity: AnalyticIdentity,
        reservations: AnalyticReservationAccess,
        processes: BpmnProcessRepository,
        graphs: ProcessGraphs,
        recorder: ProcessEventRecorder,
        boundary: AnalyticBoundary,
        clock: Clock,
        subscription: com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription,
    ): StartGuestServiceRequestUseCase =
        StartGuestServiceRequestService(work, identity, reservations, processes, graphs, recorder, boundary, clock, subscription)

    @Bean fun processGraphReader(): ProcessGraphReader = DomProcessGraphReader()

    @Bean fun processGraphs(
        processes: BpmnProcessRepository,
        reader: ProcessGraphReader,
    ) = ProcessGraphs(processes, reader)

    @Bean fun processCaseClientStepRepository(jdbc: JdbcTemplate): ProcessCaseClientStepRepository =
        JdbcProcessCaseClientStepRepository(
            jdbc,
        )

    @Bean fun processCaseAccess(
        authorization: AnalyticAuthorization,
        reservations: AnalyticReservationAccess,
        clock: Clock,
    ) = ProcessCaseAccess(authorization, reservations, clock)

    @Bean fun openProcessCaseUseCase(
        work: AnalyticUnitOfWork,
        identity: AnalyticIdentity,
        access: ProcessCaseAccess,
        subscription: com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription,
        subjects: AnalyticCaseSubjects,
        processes: BpmnProcessRepository,
        graphs: ProcessGraphs,
        recorder: ProcessEventRecorder,
        boundary: AnalyticBoundary,
        clock: Clock,
        caseSubjects: ProcessCaseSubjectRepository,
    ): OpenProcessCaseUseCase =
        OpenProcessCaseService(work, identity, access, subscription, subjects, processes, graphs, recorder, boundary, clock, caseSubjects)

    @Bean fun recordProcessStepUseCase(
        work: AnalyticUnitOfWork,
        identity: AnalyticIdentity,
        access: ProcessCaseAccess,
        subscription: com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription,
        events: ProcessEventRepository,
        clientSteps: ProcessCaseClientStepRepository,
        graphs: ProcessGraphs,
        recorder: ProcessEventRecorder,
        boundary: AnalyticBoundary,
        clock: Clock,
        payments: CheckoutPayments,
    ): RecordProcessStepUseCase =
        RecordProcessStepService(
            work,
            identity,
            access,
            subscription,
            events,
            clientSteps,
            graphs,
            recorder,
            boundary,
            clock,
            listOf(CheckoutStepPreparation(payments)),
        )

    @Bean fun abandonGuestCheckoutAttemptUseCase(
        work: AnalyticUnitOfWork,
        identity: AnalyticIdentity,
        access: ProcessCaseAccess,
        subscription: com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription,
        events: ProcessEventRepository,
        graphs: ProcessGraphs,
        recorder: ProcessEventRecorder,
        caseSubjects: ProcessCaseSubjectRepository,
        boundary: AnalyticBoundary,
        clock: Clock,
    ): AbandonGuestCheckoutAttemptUseCase =
        AbandonGuestCheckoutAttemptService(
            work,
            identity,
            access,
            subscription,
            events,
            graphs,
            recorder,
            caseSubjects,
            boundary,
            clock,
        )

    @Bean fun applyProcessStepsUseCase(
        work: AnalyticUnitOfWork,
        events: ProcessEventRepository,
        graphs: ProcessGraphs,
        recorder: ProcessEventRecorder,
    ): ApplyProcessStepsUseCase = ApplyProcessStepsService(work, events, graphs, recorder)

    @Bean fun readBpmnProcessDefinitionUseCase(
        processes: BpmnProcessRepository,
        boundary: AnalyticBoundary,
    ): ReadBpmnProcessDefinitionUseCase = ReadBpmnProcessDefinitionService(processes, boundary)

    @Bean fun receiveBottleneckAlertUseCase(
        processes: BpmnProcessRepository,
        audience: BottleneckAlertAudience,
        notifier: BottleneckAlertNotifier,
        subscription: com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription,
        boundary: AnalyticBoundary,
        clock: Clock,
        @Value("\${analytic.client-source}") clientSource: String,
        @Value("\${analytic.diflow.bottleneck-alert.access-token}") accessToken: String,
        @Value("\${analytic.diflow.bottleneck-alert.push-ttl}") pushTtl: java.time.Duration,
    ): ReceiveBottleneckAlertUseCase =
        ReceiveBottleneckAlertService(processes, audience, notifier, subscription, boundary, clock, clientSource, accessToken, pushTtl)

    @Bean fun listProcessMapsUseCase(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        processes: BpmnProcessRepository,
        insights: ProcessInsightSource,
        boundary: AnalyticBoundary,
    ): ListProcessMapsUseCase = ListProcessMapsService(identity, authorization, processes, insights, boundary)

    @Bean fun readProcessMapUseCase(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        processes: BpmnProcessRepository,
        layouts: ProcessMapLayoutReader,
        insights: ProcessInsightSource,
        boundary: AnalyticBoundary,
    ): ReadProcessMapUseCase = ReadProcessMapService(identity, authorization, processes, layouts, insights, boundary)

    @Bean fun processStepLifecycleSource(jdbc: JdbcTemplate): ProcessStepLifecycleSource = JdbcProcessStepLifecycleSource(jdbc)

    @Bean fun processReportSource(
        @Value("\${analytic.diflow.enabled}") enabled: Boolean,
        @Value("\${analytic.diflow.base-url}") baseUrl: String,
        @Value("\${analytic.diflow.access-token}") accessToken: String,
        @Value("\${analytic.client-source}") clientSource: String,
        @Value("\${analytic.diflow.standards-cache-ttl}") standardsCacheTtl: java.time.Duration,
        json: ObjectMapper,
        timeZones: AnalyticAccommodationTimeZone,
        clock: Clock,
    ): CachingProcessReportSource =
        CachingProcessReportSource(
            if (enabled) HttpDiflowProcessReportSource(baseUrl, accessToken, json, timeZones, clientSource) else disabledReportSource(),
            timeZones,
            clock,
            standardsCacheTtl,
        )

    private fun disabledReportSource(): ProcessReportSource =
        object : ProcessReportSource {
            override fun read(
                accommodationId: String,
                processId: String,
                processVersion: Int,
                from: java.time.Instant,
                until: java.time.Instant,
            ) = emptyList<com.diid.stayflow.analytic.application.result.ProcessReportRow>()

            override fun snapshot(
                accommodationId: String,
                processId: String,
                processVersion: Int,
                from: java.time.Instant,
                until: java.time.Instant,
            ) = null
        }

    @Bean fun processStandardWriter(
        @Value("\${analytic.diflow.enabled}") enabled: Boolean,
        @Value("\${analytic.diflow.base-url}") baseUrl: String,
        @Value("\${analytic.diflow.access-token}") accessToken: String,
        @Value("\${analytic.client-source}") clientSource: String,
        json: ObjectMapper,
    ): ProcessStandardWriter =
        if (enabled) {
            HttpDiflowProcessStandardWriter(baseUrl, accessToken, json, clientSource)
        } else {
            ProcessStandardWriter { _, _ ->
                throw com.diid.stayflow.analytic.domain.exception.AnalyticFailure(
                    "ANALYTIC_UNAVAILABLE",
                    com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind.UNAVAILABLE,
                    "Standards are unavailable",
                )
            }
        }

    @Bean fun updateProcessStandardUseCase(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        processes: BpmnProcessRepository,
        writer: ProcessStandardWriter,
        evictions: ProcessStandardsEviction,
        boundary: AnalyticBoundary,
    ): UpdateProcessStandardUseCase = UpdateProcessStandardService(identity, authorization, processes, writer, evictions, boundary)

    @Bean fun processWorkforceSource(jdbc: JdbcTemplate): ProcessWorkforceSource = JdbcProcessWorkforceSource(jdbc)

    @Bean fun staffWorkSource(jdbc: JdbcTemplate): StaffWorkSource = JdbcStaffWorkSource(jdbc)

    @Bean fun processCaseSource(jdbc: JdbcTemplate): ProcessCaseSource = JdbcProcessCaseSource(jdbc)

    @Bean fun processLoadSource(jdbc: JdbcTemplate): ProcessLoadSource = JdbcProcessLoadSource(jdbc)

    @Bean fun watchProcessActivityUseCase(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        processes: BpmnProcessRepository,
        insights: ProcessInsightSource,
        boundary: AnalyticBoundary,
        lifecycles: ProcessStepLifecycleSource,
    ): WatchProcessActivityUseCase = WatchProcessActivityService(identity, authorization, processes, insights, boundary, lifecycles)

    @Bean fun readProcessReportUseCase(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        processes: BpmnProcessRepository,
        source: ProcessReportSource,
        boundary: AnalyticBoundary,
        clock: Clock,
        timeZones: AnalyticAccommodationTimeZone,
    ): ReadProcessReportUseCase = ReadProcessReportService(identity, authorization, processes, source, boundary, clock, timeZones)

    @Bean fun readProcessWorkforceUseCase(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        processes: BpmnProcessRepository,
        directory: ProcessStaffDirectory,
        source: ProcessWorkforceSource,
        taskOutcomes: ProcessTaskOutcomeReader,
        boundary: AnalyticBoundary,
        clock: Clock,
    ): ReadProcessWorkforceUseCase =
        ReadProcessWorkforceService(identity, authorization, processes, directory, source, taskOutcomes, boundary, clock)

    @Bean fun readStaffPerformanceUseCase(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        directory: ProcessStaffDirectory,
        source: StaffWorkSource,
        shifts: StaffShiftSource,
        boundary: AnalyticBoundary,
        clock: Clock,
        timeZones: AnalyticAccommodationTimeZone,
    ): ReadStaffPerformanceUseCase =
        ReadStaffPerformanceService(identity, authorization, directory, source, shifts, boundary, clock, timeZones)

    @Bean fun readProcessCasesUseCase(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        processes: BpmnProcessRepository,
        layouts: ProcessMapLayoutReader,
        directory: ProcessStaffDirectory,
        source: ProcessCaseSource,
        boundary: AnalyticBoundary,
        clock: Clock,
        timeZones: AnalyticAccommodationTimeZone,
    ): ReadProcessCasesUseCase =
        ReadProcessCasesService(identity, authorization, processes, layouts, directory, source, boundary, clock, timeZones)

    @Bean fun readProcessLoadUseCase(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        processes: BpmnProcessRepository,
        layouts: ProcessMapLayoutReader,
        reports: ProcessReportSource,
        source: ProcessLoadSource,
        boundary: AnalyticBoundary,
        clock: Clock,
        timeZones: AnalyticAccommodationTimeZone,
    ): ReadProcessLoadUseCase =
        ReadProcessLoadService(identity, authorization, processes, layouts, reports, source, boundary, clock, timeZones)

    @Bean fun recordStaffTaskProgressUseCase(
        work: AnalyticUnitOfWork,
        recorder: ProcessEventRecorder,
        boundary: AnalyticBoundary,
    ): RecordStaffTaskProgressUseCase = RecordStaffTaskProgressService(work, recorder, boundary)

    @Bean fun recordGuestServiceRequestProgressUseCase(
        work: AnalyticUnitOfWork,
        graphs: ProcessGraphs,
        recorder: ProcessEventRecorder,
        boundary: AnalyticBoundary,
    ): RecordGuestServiceRequestProgressUseCase = RecordGuestServiceRequestProgressService(work, graphs, recorder, boundary)

    @Bean fun processCaseSubjectRepository(jdbc: JdbcTemplate): ProcessCaseSubjectRepository = JdbcProcessCaseSubjectRepository(jdbc)

    @Bean fun recordCheckInProcessUseCase(
        work: AnalyticUnitOfWork,
        processes: BpmnProcessRepository,
        steps: ApplyProcessStepsUseCase,
        recorder: ProcessEventRecorder,
    ): RecordCheckInProcessUseCase = RecordCheckInProcessService(work, processes, steps, recorder)

    @Bean fun recordCheckoutProgressUseCase(
        work: AnalyticUnitOfWork,
        processes: BpmnProcessRepository,
        subjects: ProcessCaseSubjectRepository,
        payments: CheckoutPayments,
        recorder: ProcessEventRecorder,
        boundary: AnalyticBoundary,
        graphs: ProcessGraphs,
    ): RecordCheckoutProgressUseCase = RecordCheckoutProgressService(work, processes, subjects, payments, recorder, boundary, graphs)

    @Bean fun recordCheckoutInspectionProgressUseCase(
        work: AnalyticUnitOfWork,
        recorder: ProcessEventRecorder,
        boundary: AnalyticBoundary,
    ): RecordCheckoutInspectionProgressUseCase = RecordCheckoutInspectionProgressService(work, recorder, boundary)

    @Bean fun abandonGuestServiceRequestsUseCase(
        work: AnalyticUnitOfWork,
        events: ProcessEventRepository,
        reservations: AnalyticReservationAccess,
        graphs: ProcessGraphs,
        recorder: ProcessEventRecorder,
        clock: Clock,
    ): AbandonGuestServiceRequestsUseCase = AbandonGuestServiceRequestsService(work, events, reservations, graphs, recorder, clock)

    /**
     * JDK 21 carriers can be pinned by Jackson monitors while Kotlin reflection waits for another lane.
     * Platform workers let that lane resume; keep the same configured limit on concurrent DiFlow calls.
     */
    @Bean(destroyMethod = "close")
    fun analyticDispatchExecutor(
        @Value("\${analytic.diflow.dispatch-concurrency}") concurrency: Int,
    ): ExecutorService = Executors.newFixedThreadPool(concurrency, Thread.ofPlatform().name("analytic-dispatch-", 0).factory())

    @Bean fun dispatchProcessEventsUseCase(
        repository: ProcessEventRepository,
        work: AnalyticUnitOfWork,
        publisher: ProcessEventPublisher,
        rejections: ProcessEventRejections,
        clock: Clock,
        @Qualifier("analyticDispatchExecutor") sender: ExecutorService,
        @Value("\${analytic.diflow.dispatch-concurrency}") concurrency: Int,
    ): DispatchProcessEventsUseCase = DispatchProcessEventsService(repository, work, publisher, rejections, clock, sender, concurrency)

    @Bean fun processEventDispatchTrigger(
        dispatch: DispatchProcessEventsUseCase,
        @Qualifier("analyticRuntimeScheduler") scheduler: ThreadPoolTaskScheduler,
        clock: Clock,
    ) = ProcessEventDispatchTrigger(dispatch, scheduler, clock)

    /** The listener, and therefore dispatch, starts only when delivery to DiFlow is enabled. */
    @Bean(destroyMethod = "close")
    fun postgresProcessEventListener(
        @Value("\${analytic.diflow.enabled}") enabled: Boolean,
        dataSource: DataSource,
        trigger: ProcessEventDispatchTrigger,
    ) = PostgresProcessEventListener(dataSource, OUTBOX_CHANNEL, trigger).also { if (enabled) it.start() }

    private companion object {
        const val OUTBOX_CHANNEL = "diflow_outbox"
    }
}
