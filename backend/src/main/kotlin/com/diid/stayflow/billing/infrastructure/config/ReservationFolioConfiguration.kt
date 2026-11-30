package com.diid.stayflow.billing.infrastructure.config

import com.diid.stayflow.billing.adapter.outbound.persistence.JdbcFolioTransferRepository
import com.diid.stayflow.billing.adapter.outbound.persistence.JdbcReservationFolioRepository
import com.diid.stayflow.billing.application.port.inbound.CheckReservationSettlementUseCase
import com.diid.stayflow.billing.application.port.inbound.FinishGroupFoliosUseCase
import com.diid.stayflow.billing.application.port.inbound.FinishReservationFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.MergeBookingFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.OpenReservationFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PriceReservationUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadCheckoutSettlementsUseCase
import com.diid.stayflow.billing.application.port.inbound.RecordFolioPaymentUseCase
import com.diid.stayflow.billing.application.port.inbound.RequireBookingChargeRoomUseCase
import com.diid.stayflow.billing.application.port.inbound.SettleReservationUseCase
import com.diid.stayflow.billing.application.port.inbound.SplitBookingFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingBookings
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.application.port.outbound.BillingPendingServices
import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.port.outbound.BillingStayStatuses
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.application.service.BillingAccess
import com.diid.stayflow.billing.application.service.CheckReservationSettlementService
import com.diid.stayflow.billing.application.service.FinishGroupFoliosService
import com.diid.stayflow.billing.application.service.FinishReservationFolioService
import com.diid.stayflow.billing.application.service.FolioAccounts
import com.diid.stayflow.billing.application.service.FolioClosure
import com.diid.stayflow.billing.application.service.FolioInvoiceProtection
import com.diid.stayflow.billing.application.service.FolioLedger
import com.diid.stayflow.billing.application.service.MergeBookingFolioService
import com.diid.stayflow.billing.application.service.OpenReservationFolioService
import com.diid.stayflow.billing.application.service.PaymentDesk
import com.diid.stayflow.billing.application.service.PriceReservationService
import com.diid.stayflow.billing.application.service.ReadCheckoutSettlementsService
import com.diid.stayflow.billing.application.service.ReadReservationFolioService
import com.diid.stayflow.billing.application.service.RecordFolioPaymentService
import com.diid.stayflow.billing.application.service.RefundNotices
import com.diid.stayflow.billing.application.service.RequireBookingChargeRoomService
import com.diid.stayflow.billing.application.service.ReservationFolios
import com.diid.stayflow.billing.application.service.SettleReservationService
import com.diid.stayflow.billing.application.service.SplitBookingFolioService
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.FolioTransferRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class ReservationFolioConfiguration {
    @Bean fun readCheckoutSettlements(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        members: ReservationFolioRepository,
        stays: BillingStayStatuses,
    ): ReadCheckoutSettlementsUseCase = ReadCheckoutSettlementsService(work, access, ledger, folios, members, stays)

    @Bean fun requireBookingChargeRoom(
        work: BillingUnitOfWork,
        access: BillingAccess,
        accounts: ReservationFolios,
    ): RequireBookingChargeRoomUseCase = RequireBookingChargeRoomService(work, access, accounts)

    @Bean fun checkReservationSettlement(
        work: BillingUnitOfWork,
        access: BillingAccess,
        accounts: ReservationFolios,
    ): CheckReservationSettlementUseCase = CheckReservationSettlementService(work, access, accounts)

    @Bean fun finishGroupFolios(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        closure: FolioClosure,
    ) = FinishGroupFoliosService(work, access, ledger, folios, closure)

    @Bean fun finishReservationFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        accounts: ReservationFolios,
        folios: FolioRepository,
        closure: FolioClosure,
        group: FinishGroupFoliosService,
    ): FinishReservationFolioUseCase = FinishReservationFolioService(work, access, accounts, folios, closure, group)

    @Bean fun priceReservation(
        work: BillingUnitOfWork,
        access: BillingAccess,
        accounts: ReservationFolios,
        folios: FolioRepository,
        vat: BillingVatRates,
    ): PriceReservationUseCase = PriceReservationService(work, access, accounts, folios, vat)

    @Bean fun recordFolioPayment(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        accounts: FolioAccounts,
        reservations: ReservationFolios,
        stays: BillingStays,
        desk: PaymentDesk,
        audit: BillingAudit,
        locks: BillingLocks,
        notices: RefundNotices,
    ): RecordFolioPaymentUseCase =
        RecordFolioPaymentService(work, access, ledger, accounts, reservations, stays, desk, audit, locks, notices)

    @Bean fun reservationFolioRepository(jdbc: JdbcTemplate): ReservationFolioRepository = JdbcReservationFolioRepository(jdbc)

    @Bean fun folioTransferRepository(jdbc: JdbcTemplate): FolioTransferRepository = JdbcFolioTransferRepository(jdbc)

    @Bean fun folioAccounts(
        members: ReservationFolioRepository,
        stays: BillingStays,
        bookings: BillingBookings,
    ) = FolioAccounts(members, stays, bookings)

    @Bean fun reservationFolios(
        ledger: FolioLedger,
        folios: FolioRepository,
        members: ReservationFolioRepository,
        stays: BillingStays,
        invoiceProtection: FolioInvoiceProtection,
        services: BillingPendingServices,
    ) = ReservationFolios(ledger, folios, members, stays, invoiceProtection, services)

    @Bean fun openReservationFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        members: ReservationFolioRepository,
        stays: BillingStays,
        locks: BillingLocks,
        accounts: ReservationFolios,
    ): OpenReservationFolioUseCase = OpenReservationFolioService(work, access, ledger, folios, members, stays, locks, accounts)

    @Bean fun readReservationFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        accounts: ReservationFolios,
        receivables: BillingReceivables,
    ) = ReadReservationFolioService(work, access, ledger, accounts, receivables)

    @Bean fun settleReservation(
        work: BillingUnitOfWork,
        access: BillingAccess,
        accounts: ReservationFolios,
    ): SettleReservationUseCase = SettleReservationService(work, access, accounts)

    @Bean fun splitBookingFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        members: ReservationFolioRepository,
        transfers: FolioTransferRepository,
        invoiceProtection: FolioInvoiceProtection,
    ): SplitBookingFolioUseCase = SplitBookingFolioService(work, access, ledger, folios, members, transfers, invoiceProtection)

    @Bean fun mergeBookingFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        members: ReservationFolioRepository,
        transfers: FolioTransferRepository,
    ): MergeBookingFolioUseCase = MergeBookingFolioService(work, access, ledger, folios, members, transfers)
}
