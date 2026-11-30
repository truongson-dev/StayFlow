package com.diid.stayflow.einvoice.infrastructure.config

import com.diid.stayflow.einvoice.adapter.outbound.email.EmailEinvoiceFailureMail
import com.diid.stayflow.einvoice.adapter.outbound.logging.LoggingEinvoiceNoticeFailures
import com.diid.stayflow.einvoice.adapter.outbound.misa.HttpMisaGateway
import com.diid.stayflow.einvoice.adapter.outbound.persistence.JdbcCheckoutDraftQueue
import com.diid.stayflow.einvoice.adapter.outbound.persistence.JdbcEinvoiceFactsReader
import com.diid.stayflow.einvoice.adapter.outbound.persistence.JdbcEinvoiceLocks
import com.diid.stayflow.einvoice.adapter.outbound.persistence.JdbcEinvoiceProviderLocks
import com.diid.stayflow.einvoice.adapter.outbound.persistence.JdbcEinvoiceRepository
import com.diid.stayflow.einvoice.adapter.outbound.persistence.JdbcProviderAttemptRepository
import com.diid.stayflow.einvoice.adapter.outbound.persistence.JdbcProviderConfigRepository
import com.diid.stayflow.einvoice.adapter.outbound.security.AesGcmEinvoiceSecretSealer
import com.diid.stayflow.einvoice.adapter.outbound.security.EinvoiceSecretKeys
import com.diid.stayflow.einvoice.adapter.outbound.transaction.SpringEinvoiceUnitOfWork
import com.diid.stayflow.einvoice.adapter.outbound.xlsx.PoiEinvoiceWorkbook
import com.diid.stayflow.einvoice.application.port.inbound.CancelEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.CreateCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.CreateEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.DeleteEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ExportEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.IssueEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ListEinvoicesUseCase
import com.diid.stayflow.einvoice.application.port.inbound.PreviewEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ProcessCheckoutDraftsUseCase
import com.diid.stayflow.einvoice.application.port.inbound.QueueCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReadBookingEinvoiceIssuedUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReadEinvoiceFactsUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReadEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReadProviderConfigUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReconcileDueEinvoicesUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReconcileEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.RecordManualIssueUseCase
import com.diid.stayflow.einvoice.application.port.inbound.RequestConnectionTestChallengeUseCase
import com.diid.stayflow.einvoice.application.port.inbound.RequestProviderConfigChallengeUseCase
import com.diid.stayflow.einvoice.application.port.inbound.SaveProviderConfigUseCase
import com.diid.stayflow.einvoice.application.port.inbound.SummarizeEinvoicesUseCase
import com.diid.stayflow.einvoice.application.port.inbound.TestProviderConnectionUseCase
import com.diid.stayflow.einvoice.application.port.inbound.UpdateEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.CheckoutDraftQueue
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAccommodations
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceActionVerification
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuthorization
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceBookings
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFactsReader
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFailureMail
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScopes
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceGuests
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceIdentity
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceLocks
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceNoticeFailures
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceOwners
import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderGateway
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderLocks
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceReceivables
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceRoomStays
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceSecretSealer
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceSubscription
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceWorkbook
import com.diid.stayflow.einvoice.application.service.CancelEinvoiceService
import com.diid.stayflow.einvoice.application.service.CreateCheckoutDraftService
import com.diid.stayflow.einvoice.application.service.CreateEinvoiceService
import com.diid.stayflow.einvoice.application.service.DeleteEinvoiceService
import com.diid.stayflow.einvoice.application.service.EinvoiceAccess
import com.diid.stayflow.einvoice.application.service.EinvoiceDrafts
import com.diid.stayflow.einvoice.application.service.EinvoiceFailureNotices
import com.diid.stayflow.einvoice.application.service.EinvoiceLedger
import com.diid.stayflow.einvoice.application.service.ExportEinvoiceService
import com.diid.stayflow.einvoice.application.service.IssueEinvoiceService
import com.diid.stayflow.einvoice.application.service.ListEinvoicesService
import com.diid.stayflow.einvoice.application.service.MisaDesk
import com.diid.stayflow.einvoice.application.service.MisaReconciler
import com.diid.stayflow.einvoice.application.service.PreviewEinvoiceService
import com.diid.stayflow.einvoice.application.service.ProcessCheckoutDraftsService
import com.diid.stayflow.einvoice.application.service.ProviderSettings
import com.diid.stayflow.einvoice.application.service.QueueCheckoutDraftService
import com.diid.stayflow.einvoice.application.service.ReadBookingEinvoiceIssuedService
import com.diid.stayflow.einvoice.application.service.ReadEinvoiceFactsService
import com.diid.stayflow.einvoice.application.service.ReadEinvoiceService
import com.diid.stayflow.einvoice.application.service.ReadProviderConfigService
import com.diid.stayflow.einvoice.application.service.ReconcileDueEinvoicesService
import com.diid.stayflow.einvoice.application.service.ReconcileEinvoiceService
import com.diid.stayflow.einvoice.application.service.RecordManualIssueService
import com.diid.stayflow.einvoice.application.service.RequestConnectionTestChallengeService
import com.diid.stayflow.einvoice.application.service.RequestProviderConfigChallengeService
import com.diid.stayflow.einvoice.application.service.SaveProviderConfigService
import com.diid.stayflow.einvoice.application.service.SummarizeEinvoicesService
import com.diid.stayflow.einvoice.application.service.TestProviderConnectionService
import com.diid.stayflow.einvoice.application.service.UpdateEinvoiceService
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderAttemptRepository
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderConfigRepository
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.core.env.Environment
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock
import javax.sql.DataSource

@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:einvoice.properties")
class EinvoiceBeans {
    @Bean fun checkoutDraftQueue(jdbc: JdbcTemplate): CheckoutDraftQueue = JdbcCheckoutDraftQueue(jdbc)

    @Bean fun queueCheckoutDraft(
        work: EinvoiceUnitOfWork,
        queue: CheckoutDraftQueue,
        clock: Clock,
        policies: EinvoicePolicies,
    ): QueueCheckoutDraftUseCase = QueueCheckoutDraftService(work, queue, clock, policies)

    @Bean fun processCheckoutDrafts(
        work: EinvoiceUnitOfWork,
        queue: CheckoutDraftQueue,
        drafts: CreateCheckoutDraftUseCase,
        clock: Clock,
    ): ProcessCheckoutDraftsUseCase = ProcessCheckoutDraftsService(work, queue, drafts, clock)

    @Bean fun einvoiceUnitOfWork(manager: PlatformTransactionManager): EinvoiceUnitOfWork = SpringEinvoiceUnitOfWork(manager)

    @Bean fun einvoiceLocks(jdbc: JdbcTemplate): EinvoiceLocks = JdbcEinvoiceLocks(jdbc)

    @Bean fun einvoiceProviderLocks(dataSource: DataSource): EinvoiceProviderLocks = JdbcEinvoiceProviderLocks(dataSource)

    @Bean fun einvoiceRepository(jdbc: JdbcTemplate): EinvoiceRepository = JdbcEinvoiceRepository(jdbc)

    @Bean fun einvoiceProviderAttemptRepository(jdbc: JdbcTemplate): ProviderAttemptRepository = JdbcProviderAttemptRepository(jdbc)

    @Bean fun einvoiceProviderConfigRepository(jdbc: JdbcTemplate): ProviderConfigRepository = JdbcProviderConfigRepository(jdbc)

    @Bean fun einvoiceSecretSealer(environment: Environment): EinvoiceSecretSealer =
        AesGcmEinvoiceSecretSealer(
            EinvoiceSecretKeys.parse(
                environment.getProperty("einvoice.data-protection.key-id", ""),
                environment.getProperty("einvoice.data-protection.key", ""),
                environment.getProperty("einvoice.data-protection.retired-keys", ""),
            ),
        )

    @Bean fun einvoiceProviderGateway(environment: Environment): EinvoiceProviderGateway =
        HttpMisaGateway(
            environment.getRequiredProperty("einvoice.misa.webapp-sandbox-url"),
            environment.getRequiredProperty("einvoice.misa.webapp-production-url"),
        )

    @Bean fun einvoiceWorkbook(): EinvoiceWorkbook = PoiEinvoiceWorkbook()

    @Bean fun einvoiceProviderSettings(environment: Environment) =
        ProviderSettings(environment.getProperty("einvoice.misa.allowed-endpoints", "").split(','))

    @Bean fun einvoiceAccess(
        identity: EinvoiceIdentity,
        authorization: EinvoiceAuthorization,
        accommodations: EinvoiceAccommodations,
        subscription: EinvoiceSubscription,
        clock: Clock,
    ) = EinvoiceAccess(identity, authorization, accommodations, subscription, clock)

    @Bean fun einvoiceLedger(
        invoices: EinvoiceRepository,
        bookings: EinvoiceBookings,
        financialScopes: EinvoiceFinancialScopes,
    ) = EinvoiceLedger(invoices, bookings, financialScopes)

    @Bean fun einvoiceDrafts(
        invoices: EinvoiceRepository,
        locks: EinvoiceLocks,
        policies: EinvoicePolicies,
        bookings: EinvoiceBookings,
        guests: EinvoiceGuests,
        roomStays: EinvoiceRoomStays,
        receivables: EinvoiceReceivables,
        audit: EinvoiceAudit,
        financialScopes: EinvoiceFinancialScopes,
    ) = EinvoiceDrafts(invoices, locks, policies, bookings, guests, roomStays, receivables, audit, financialScopes)

    @Bean fun misaDesk(
        work: EinvoiceUnitOfWork,
        configs: ProviderConfigRepository,
        attempts: ProviderAttemptRepository,
        policies: EinvoicePolicies,
        sealer: EinvoiceSecretSealer,
        locks: EinvoiceProviderLocks,
        clock: Clock,
    ) = MisaDesk(work, configs, attempts, policies, sealer, locks, clock)

    @Bean fun misaReconciler(
        work: EinvoiceUnitOfWork,
        invoices: EinvoiceRepository,
        ledger: EinvoiceLedger,
        desk: MisaDesk,
        gateway: EinvoiceProviderGateway,
        clock: Clock,
        audit: EinvoiceAudit,
        failures: EinvoiceFailureNotices,
    ) = MisaReconciler(work, invoices, ledger, desk, gateway, clock, audit, failures)

    @Bean fun einvoiceFailureMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
    ): EinvoiceFailureMail = EmailEinvoiceFailureMail(mailer, notices)

    @Bean fun einvoiceFailureNotices(
        owners: EinvoiceOwners,
        mail: EinvoiceFailureMail,
        failures: EinvoiceNoticeFailures,
    ) = EinvoiceFailureNotices(owners, mail, failures)

    @Bean fun einvoiceNoticeFailures(): EinvoiceNoticeFailures = LoggingEinvoiceNoticeFailures()

    @Bean fun listEinvoices(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        ledger: EinvoiceLedger,
    ): ListEinvoicesUseCase = ListEinvoicesService(work, access, invoices, ledger)

    @Bean fun summarizeEinvoices(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        policies: EinvoicePolicies,
    ): SummarizeEinvoicesUseCase = SummarizeEinvoicesService(work, access, invoices, policies)

    @Bean fun readEinvoice(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        ledger: EinvoiceLedger,
    ): ReadEinvoiceUseCase = ReadEinvoiceService(work, access, ledger)

    @Bean fun createEinvoice(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        drafts: EinvoiceDrafts,
        ledger: EinvoiceLedger,
    ): CreateEinvoiceUseCase = CreateEinvoiceService(work, access, drafts, ledger)

    @Bean fun createCheckoutDraft(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        drafts: EinvoiceDrafts,
        ledger: EinvoiceLedger,
        queue: CheckoutDraftQueue,
    ): CreateCheckoutDraftUseCase = CreateCheckoutDraftService(work, access, drafts, ledger, queue)

    @Bean fun updateEinvoice(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        ledger: EinvoiceLedger,
        audit: EinvoiceAudit,
    ): UpdateEinvoiceUseCase = UpdateEinvoiceService(work, access, invoices, ledger, audit)

    @Bean fun deleteEinvoice(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        attempts: ProviderAttemptRepository,
        ledger: EinvoiceLedger,
        audit: EinvoiceAudit,
    ): DeleteEinvoiceUseCase = DeleteEinvoiceService(work, access, invoices, attempts, ledger, audit)

    @Bean fun exportEinvoice(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        ledger: EinvoiceLedger,
        workbook: EinvoiceWorkbook,
        drafts: EinvoiceDrafts,
        audit: EinvoiceAudit,
    ): ExportEinvoiceUseCase = ExportEinvoiceService(work, access, invoices, ledger, workbook, drafts, audit)

    @Bean fun recordManualIssue(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        ledger: EinvoiceLedger,
        drafts: EinvoiceDrafts,
        audit: EinvoiceAudit,
    ): RecordManualIssueUseCase = RecordManualIssueService(work, access, invoices, ledger, drafts, audit)

    @Bean fun cancelEinvoice(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        ledger: EinvoiceLedger,
        audit: EinvoiceAudit,
    ): CancelEinvoiceUseCase = CancelEinvoiceService(work, access, invoices, ledger, audit)

    @Bean fun previewEinvoice(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        ledger: EinvoiceLedger,
        desk: MisaDesk,
        gateway: EinvoiceProviderGateway,
        reconciler: MisaReconciler,
        drafts: EinvoiceDrafts,
        audit: EinvoiceAudit,
    ): PreviewEinvoiceUseCase = PreviewEinvoiceService(work, access, invoices, ledger, desk, gateway, reconciler, drafts, audit)

    @Bean fun issueEinvoice(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        ledger: EinvoiceLedger,
        desk: MisaDesk,
        gateway: EinvoiceProviderGateway,
        drafts: EinvoiceDrafts,
        audit: EinvoiceAudit,
        failures: EinvoiceFailureNotices,
    ): IssueEinvoiceUseCase = IssueEinvoiceService(work, access, invoices, ledger, desk, gateway, drafts, audit, failures)

    @Bean fun reconcileEinvoice(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        ledger: EinvoiceLedger,
        desk: MisaDesk,
        reconciler: MisaReconciler,
    ): ReconcileEinvoiceUseCase = ReconcileEinvoiceService(work, access, ledger, desk, reconciler)

    @Bean fun reconcileDueEinvoices(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
        desk: MisaDesk,
        reconciler: MisaReconciler,
        clock: Clock,
        audit: EinvoiceAudit,
        failures: EinvoiceFailureNotices,
    ): ReconcileDueEinvoicesUseCase = ReconcileDueEinvoicesService(work, access, invoices, desk, reconciler, clock, audit, failures)

    @Bean fun readProviderConfig(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        configs: ProviderConfigRepository,
        settings: ProviderSettings,
    ): ReadProviderConfigUseCase = ReadProviderConfigService(work, access, configs, settings)

    @Bean fun requestProviderConfigChallenge(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        configs: ProviderConfigRepository,
        settings: ProviderSettings,
        verification: EinvoiceActionVerification,
    ): RequestProviderConfigChallengeUseCase = RequestProviderConfigChallengeService(work, access, configs, settings, verification)

    @Bean fun saveProviderConfig(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        configs: ProviderConfigRepository,
        settings: ProviderSettings,
        verification: EinvoiceActionVerification,
        sealer: EinvoiceSecretSealer,
        audit: EinvoiceAudit,
    ): SaveProviderConfigUseCase = SaveProviderConfigService(work, access, configs, settings, verification, sealer, audit)

    @Bean fun requestConnectionTestChallenge(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        configs: ProviderConfigRepository,
        settings: ProviderSettings,
        verification: EinvoiceActionVerification,
    ): RequestConnectionTestChallengeUseCase = RequestConnectionTestChallengeService(work, access, configs, settings, verification)

    @Bean fun testProviderConnection(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        configs: ProviderConfigRepository,
        settings: ProviderSettings,
        verification: EinvoiceActionVerification,
        desk: MisaDesk,
        gateway: EinvoiceProviderGateway,
    ): TestProviderConnectionUseCase = TestProviderConnectionService(work, access, configs, settings, verification, desk, gateway)

    @Bean fun einvoiceFactsReader(jdbc: JdbcTemplate): EinvoiceFactsReader = JdbcEinvoiceFactsReader(jdbc)

    @Bean fun readEinvoiceFacts(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceFactsReader,
    ): ReadEinvoiceFactsUseCase = ReadEinvoiceFactsService(work, access, invoices)

    @Bean fun readBookingEinvoiceIssued(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
    ): ReadBookingEinvoiceIssuedUseCase = ReadBookingEinvoiceIssuedService(work, access, invoices)
}
