package com.diid.stayflow.finance.infrastructure.config

import com.diid.stayflow.finance.adapter.outbound.logging.LoggingDebtReminderFailures
import com.diid.stayflow.finance.adapter.outbound.persistence.JdbcFinanceDebtCreationRequests
import com.diid.stayflow.finance.adapter.outbound.persistence.JdbcReceivableRefundLedger
import com.diid.stayflow.finance.adapter.outbound.persistence.JpaBusinessDayRepository
import com.diid.stayflow.finance.adapter.outbound.persistence.JpaCashEntryRepository
import com.diid.stayflow.finance.adapter.outbound.persistence.JpaCashShiftRepository
import com.diid.stayflow.finance.adapter.outbound.persistence.JpaDebtRepository
import com.diid.stayflow.finance.adapter.outbound.persistence.JpaFinanceLocks
import com.diid.stayflow.finance.adapter.outbound.persistence.mapper.FinancePersistenceMapper
import com.diid.stayflow.finance.adapter.outbound.transaction.SpringFinanceUnitOfWork
import com.diid.stayflow.finance.application.port.inbound.CloseBusinessDayUseCase
import com.diid.stayflow.finance.application.port.inbound.CloseCashShiftUseCase
import com.diid.stayflow.finance.application.port.inbound.CreateCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.CreateDebtUseCase
import com.diid.stayflow.finance.application.port.inbound.CreditReceivableUseCase
import com.diid.stayflow.finance.application.port.inbound.InitializeBusinessDayUseCase
import com.diid.stayflow.finance.application.port.inbound.ListBusinessDayHistoryUseCase
import com.diid.stayflow.finance.application.port.inbound.ListCashEntriesUseCase
import com.diid.stayflow.finance.application.port.inbound.ListCashShiftsUseCase
import com.diid.stayflow.finance.application.port.inbound.ListDebtsUseCase
import com.diid.stayflow.finance.application.port.inbound.OpenCashShiftUseCase
import com.diid.stayflow.finance.application.port.inbound.OpenPayableUseCase
import com.diid.stayflow.finance.application.port.inbound.OpenReceivableUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadBusinessDayChecklistUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashBusinessDateUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashEntryByIdempotencyKeyUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashHourFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashShiftClosersOnDutyUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashShiftUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadClosedBusinessDayUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCurrentCashShiftUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadDebtFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadOpenCashShiftUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadReceivableBalancesUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadReceivablePartiesUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadSupplierPayablesUseCase
import com.diid.stayflow.finance.application.port.inbound.RecordCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.RefundSettledReceivableUseCase
import com.diid.stayflow.finance.application.port.inbound.RemindDueDebtsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReverseOwnedCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.SearchReceivablePartiesUseCase
import com.diid.stayflow.finance.application.port.inbound.SettleDebtUseCase
import com.diid.stayflow.finance.application.port.inbound.SummarizeCashEntriesUseCase
import com.diid.stayflow.finance.application.port.inbound.SummarizeDebtsUseCase
import com.diid.stayflow.finance.application.port.inbound.UpdateDebtUseCase
import com.diid.stayflow.finance.application.port.inbound.VoidCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.VoidDebtUseCase
import com.diid.stayflow.finance.application.port.inbound.VoidPayableUseCase
import com.diid.stayflow.finance.application.port.outbound.DebtReminderAudiences
import com.diid.stayflow.finance.application.port.outbound.DebtReminderFailures
import com.diid.stayflow.finance.application.port.outbound.DebtReminderNotices
import com.diid.stayflow.finance.application.port.outbound.FinanceAccommodations
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuthorization
import com.diid.stayflow.finance.application.port.outbound.FinanceBusinessDayChecks
import com.diid.stayflow.finance.application.port.outbound.FinanceCloserDirectory
import com.diid.stayflow.finance.application.port.outbound.FinanceDebtCreationRequests
import com.diid.stayflow.finance.application.port.outbound.FinanceIdentity
import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.application.port.outbound.FinancePolicies
import com.diid.stayflow.finance.application.port.outbound.FinanceTasks
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.port.outbound.ReceivableRefundLedger
import com.diid.stayflow.finance.application.service.BusinessDayChecklist
import com.diid.stayflow.finance.application.service.BusinessDays
import com.diid.stayflow.finance.application.service.CashBook
import com.diid.stayflow.finance.application.service.CloseBusinessDayService
import com.diid.stayflow.finance.application.service.CloseCashShiftService
import com.diid.stayflow.finance.application.service.CreateCashEntryService
import com.diid.stayflow.finance.application.service.CreateDebtService
import com.diid.stayflow.finance.application.service.CreditReceivableService
import com.diid.stayflow.finance.application.service.DebtCodes
import com.diid.stayflow.finance.application.service.FinanceAccess
import com.diid.stayflow.finance.application.service.InitializeBusinessDayService
import com.diid.stayflow.finance.application.service.ListBusinessDayHistoryService
import com.diid.stayflow.finance.application.service.ListCashEntriesService
import com.diid.stayflow.finance.application.service.ListCashShiftsService
import com.diid.stayflow.finance.application.service.ListDebtsService
import com.diid.stayflow.finance.application.service.OpenCashShiftService
import com.diid.stayflow.finance.application.service.OpenPayableService
import com.diid.stayflow.finance.application.service.OpenReceivableService
import com.diid.stayflow.finance.application.service.ReadBusinessDayChecklistService
import com.diid.stayflow.finance.application.service.ReadCashBusinessDateService
import com.diid.stayflow.finance.application.service.ReadCashEntryByIdempotencyKeyService
import com.diid.stayflow.finance.application.service.ReadCashFactsService
import com.diid.stayflow.finance.application.service.ReadCashHourFactsService
import com.diid.stayflow.finance.application.service.ReadCashShiftClosersOnDutyService
import com.diid.stayflow.finance.application.service.ReadCashShiftService
import com.diid.stayflow.finance.application.service.ReadClosedBusinessDayService
import com.diid.stayflow.finance.application.service.ReadCurrentCashShiftService
import com.diid.stayflow.finance.application.service.ReadDebtFactsService
import com.diid.stayflow.finance.application.service.ReadOpenCashShiftService
import com.diid.stayflow.finance.application.service.ReadReceivableBalancesService
import com.diid.stayflow.finance.application.service.ReadReceivablePartiesService
import com.diid.stayflow.finance.application.service.ReadSupplierPayablesService
import com.diid.stayflow.finance.application.service.RecordCashEntryService
import com.diid.stayflow.finance.application.service.RefundSettledReceivableService
import com.diid.stayflow.finance.application.service.RemindDueDebtsService
import com.diid.stayflow.finance.application.service.ReverseOwnedCashEntryService
import com.diid.stayflow.finance.application.service.SearchReceivablePartiesService
import com.diid.stayflow.finance.application.service.SettleDebtService
import com.diid.stayflow.finance.application.service.SummarizeCashEntriesService
import com.diid.stayflow.finance.application.service.SummarizeDebtsService
import com.diid.stayflow.finance.application.service.UpdateDebtService
import com.diid.stayflow.finance.application.service.VoidCashEntryService
import com.diid.stayflow.finance.application.service.VoidDebtService
import com.diid.stayflow.finance.application.service.VoidPayableService
import com.diid.stayflow.finance.domain.port.outbound.BusinessDayRepository
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.service.BusinessDayClosingPolicy
import com.diid.stayflow.finance.domain.service.CashShiftPolicy
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:finance.properties")
class FinanceBeans {
    @Bean fun financeRequestLedger(jdbc: org.springframework.jdbc.core.JdbcTemplate): FinanceDebtCreationRequests =
        JdbcFinanceDebtCreationRequests(jdbc)

    @Bean fun financeUnitOfWork(manager: PlatformTransactionManager): FinanceUnitOfWork = SpringFinanceUnitOfWork(manager)

    @Bean fun financePersistenceMapper(json: ObjectMapper) = FinancePersistenceMapper(json)

    @Bean fun financeLocks(entityManager: EntityManager): FinanceLocks = JpaFinanceLocks(entityManager)

    @Bean fun cashShiftRepository(
        entityManager: EntityManager,
        mapper: FinancePersistenceMapper,
    ): CashShiftRepository = JpaCashShiftRepository(entityManager, mapper)

    @Bean fun cashEntryRepository(
        entityManager: EntityManager,
        mapper: FinancePersistenceMapper,
    ): CashEntryRepository = JpaCashEntryRepository(entityManager, mapper)

    @Bean fun debtRepository(
        entityManager: EntityManager,
        mapper: FinancePersistenceMapper,
    ): DebtRepository = JpaDebtRepository(entityManager, mapper)

    @Bean fun businessDayRepository(entityManager: EntityManager): BusinessDayRepository = JpaBusinessDayRepository(entityManager)

    @Bean fun businessDayClosingPolicy() = BusinessDayClosingPolicy()

    @Bean fun listBusinessDayHistory(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        days: BusinessDayRepository,
    ): ListBusinessDayHistoryUseCase = ListBusinessDayHistoryService(work, access, days)

    @Bean fun readClosedBusinessDay(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        days: BusinessDayRepository,
    ): ReadClosedBusinessDayUseCase = ReadClosedBusinessDayService(work, access, days)

    @Bean fun readCashBusinessDate(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        days: BusinessDays,
    ): ReadCashBusinessDateUseCase = ReadCashBusinessDateService(work, access, days)

    @Bean fun businessDays(
        days: BusinessDayRepository,
        locks: FinanceLocks,
        policies: FinancePolicies,
        policy: BusinessDayClosingPolicy,
        clock: Clock,
    ) = BusinessDays(days, locks, policies, policy, clock)

    @Bean fun businessDayChecklist(
        checks: FinanceBusinessDayChecks,
        shifts: CashShiftRepository,
        policies: FinancePolicies,
    ) = BusinessDayChecklist(checks, shifts, policies)

    @Bean fun initializeBusinessDay(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        days: BusinessDays,
    ): InitializeBusinessDayUseCase = InitializeBusinessDayService(work, access, days)

    @Bean fun closeBusinessDay(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        days: BusinessDays,
        checklist: BusinessDayChecklist,
        audit: FinanceAudit,
    ): CloseBusinessDayUseCase = CloseBusinessDayService(work, access, days, checklist, audit)

    @Bean fun readBusinessDayChecklist(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        days: BusinessDays,
        checklist: BusinessDayChecklist,
    ): ReadBusinessDayChecklistUseCase = ReadBusinessDayChecklistService(work, access, days, checklist)

    @Bean fun financeAccess(
        identity: FinanceIdentity,
        authorization: FinanceAuthorization,
        accommodations: FinanceAccommodations,
        clock: Clock,
    ) = FinanceAccess(identity, authorization, accommodations, clock)

    @Bean fun cashShiftPolicy() = CashShiftPolicy()

    @Bean fun cashBook(
        shifts: CashShiftRepository,
        entries: CashEntryRepository,
        policies: FinancePolicies,
        policy: CashShiftPolicy,
        locks: FinanceLocks,
        days: BusinessDays,
    ) = CashBook(shifts, entries, policies, policy, locks, days)

    @Bean fun debtCodes(
        locks: FinanceLocks,
        debts: DebtRepository,
    ) = DebtCodes(locks, debts)

    @Bean fun listCashShifts(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        shifts: CashShiftRepository,
        book: CashBook,
    ): ListCashShiftsUseCase = ListCashShiftsService(work, access, shifts, book)

    @Bean fun readCurrentCashShift(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        shifts: CashShiftRepository,
        book: CashBook,
    ): ReadCurrentCashShiftUseCase = ReadCurrentCashShiftService(work, access, shifts, book)

    @Bean fun readCashShiftClosersOnDuty(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        closers: FinanceCloserDirectory,
    ): ReadCashShiftClosersOnDutyUseCase = ReadCashShiftClosersOnDutyService(work, access, closers)

    @Bean fun readCashShift(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        shifts: CashShiftRepository,
        book: CashBook,
    ): ReadCashShiftUseCase = ReadCashShiftService(work, access, shifts, book)

    @Bean fun openCashShift(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        locks: FinanceLocks,
        shifts: CashShiftRepository,
        book: CashBook,
        policy: CashShiftPolicy,
        clock: Clock,
        audit: FinanceAudit,
    ): OpenCashShiftUseCase = OpenCashShiftService(work, access, locks, shifts, book, policy, clock, audit)

    @Bean fun closeCashShift(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        shifts: CashShiftRepository,
        book: CashBook,
        audit: FinanceAudit,
    ): CloseCashShiftUseCase = CloseCashShiftService(work, access, shifts, book, audit)

    @Bean fun listCashEntries(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        entries: CashEntryRepository,
    ): ListCashEntriesUseCase = ListCashEntriesService(work, access, entries)

    @Bean fun summarizeCashEntries(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        entries: CashEntryRepository,
    ): SummarizeCashEntriesUseCase = SummarizeCashEntriesService(work, access, entries)

    @Bean fun createCashEntry(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        locks: FinanceLocks,
        entries: CashEntryRepository,
        tasks: FinanceTasks,
        book: CashBook,
        audit: FinanceAudit,
    ): CreateCashEntryUseCase = CreateCashEntryService(work, access, locks, entries, tasks, book, audit)

    @Bean fun voidCashEntry(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        entries: CashEntryRepository,
        book: CashBook,
        audit: FinanceAudit,
    ): VoidCashEntryUseCase = VoidCashEntryService(work, access, entries, book, audit)

    @Bean fun listDebts(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
    ): ListDebtsUseCase = ListDebtsService(work, access, debts)

    @Bean fun summarizeDebts(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
    ): SummarizeDebtsUseCase = SummarizeDebtsService(work, access, debts)

    @Bean fun createDebt(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
        codes: DebtCodes,
        requests: FinanceDebtCreationRequests,
        locks: FinanceLocks,
        audit: FinanceAudit,
    ): CreateDebtUseCase = CreateDebtService(work, access, debts, codes, requests, locks, audit)

    @Bean fun updateDebt(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
        audit: FinanceAudit,
    ): UpdateDebtUseCase = UpdateDebtService(work, access, debts, audit)

    @Bean fun voidDebt(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
        audit: FinanceAudit,
    ): VoidDebtUseCase = VoidDebtService(work, access, debts, audit)

    @Bean fun settleDebt(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        locks: FinanceLocks,
        debts: DebtRepository,
        book: CashBook,
        audit: FinanceAudit,
    ): SettleDebtUseCase = SettleDebtService(work, access, locks, debts, book, audit)

    @Bean fun recordCashEntry(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        book: CashBook,
    ): RecordCashEntryUseCase = RecordCashEntryService(work, access, book)

    @Bean fun reverseOwnedCashEntry(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        entries: CashEntryRepository,
        book: CashBook,
    ): ReverseOwnedCashEntryUseCase = ReverseOwnedCashEntryService(work, access, entries, book)

    @Bean fun openPayable(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
        codes: DebtCodes,
    ): OpenPayableUseCase = OpenPayableService(work, access, debts, codes)

    @Bean fun remindDueDebts(
        work: FinanceUnitOfWork,
        debts: DebtRepository,
        audiences: DebtReminderAudiences,
        notices: DebtReminderNotices,
        failures: DebtReminderFailures,
        clock: Clock,
    ): RemindDueDebtsUseCase = RemindDueDebtsService(work, debts, audiences, notices, failures, clock)

    @Bean fun debtReminderFailures(): DebtReminderFailures = LoggingDebtReminderFailures()

    @Bean fun voidPayable(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
    ): VoidPayableUseCase = VoidPayableService(work, access, debts)

    @Bean fun openReceivable(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
        codes: DebtCodes,
    ): OpenReceivableUseCase = OpenReceivableService(work, access, debts, codes)

    @Bean fun receivableRefundLedger(jdbc: org.springframework.jdbc.core.JdbcTemplate): ReceivableRefundLedger =
        JdbcReceivableRefundLedger(
            jdbc,
        )

    @Bean fun refundSettledReceivable(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
        book: CashBook,
        refunds: ReceivableRefundLedger,
    ): RefundSettledReceivableUseCase = RefundSettledReceivableService(work, access, debts, book, refunds)

    @Bean fun readReceivableBalances(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
    ): ReadReceivableBalancesUseCase = ReadReceivableBalancesService(work, access, debts)

    @Bean fun creditReceivable(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
    ): CreditReceivableUseCase = CreditReceivableService(work, access, debts)

    @Bean fun readCashFacts(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        shifts: CashShiftRepository,
        book: CashBook,
    ): ReadCashFactsUseCase = ReadCashFactsService(work, access, shifts, book)

    @Bean fun readCashHourFacts(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        entries: CashEntryRepository,
    ): ReadCashHourFactsUseCase = ReadCashHourFactsService(work, access, entries)

    @Bean fun readDebtFacts(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        debts: DebtRepository,
    ): ReadDebtFactsUseCase = ReadDebtFactsService(work, access, debts)

    @Bean fun readOpenCashShift(
        work: FinanceUnitOfWork,
        access: FinanceAccess,
        shifts: CashShiftRepository,
    ): ReadOpenCashShiftUseCase = ReadOpenCashShiftService(work, access, shifts)

    @Bean fun readSupplierPayables(
        work: FinanceUnitOfWork,
        debts: DebtRepository,
    ): ReadSupplierPayablesUseCase = ReadSupplierPayablesService(work, debts)

    @Bean fun readReceivableParties(
        work: FinanceUnitOfWork,
        debts: DebtRepository,
    ): ReadReceivablePartiesUseCase = ReadReceivablePartiesService(work, debts)

    @Bean fun searchReceivableParties(
        work: FinanceUnitOfWork,
        debts: DebtRepository,
    ): SearchReceivablePartiesUseCase = SearchReceivablePartiesService(work, debts)

    @Bean fun readCashEntryByIdempotencyKey(
        work: FinanceUnitOfWork,
        entries: CashEntryRepository,
    ): ReadCashEntryByIdempotencyKeyUseCase = ReadCashEntryByIdempotencyKeyService(work, entries)
}
