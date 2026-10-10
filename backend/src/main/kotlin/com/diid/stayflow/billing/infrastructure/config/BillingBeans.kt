package com.diid.stayflow.billing.infrastructure.config

import com.diid.stayflow.billing.adapter.outbound.email.EmailBillingRefundMail
import com.diid.stayflow.billing.adapter.outbound.logging.LoggingBillingRefundNoticeFailures
import com.diid.stayflow.billing.adapter.outbound.persistence.JdbcBillingAdjustmentRequests
import com.diid.stayflow.billing.adapter.outbound.persistence.JdbcBillingLocks
import com.diid.stayflow.billing.adapter.outbound.persistence.JdbcFolioRepository
import com.diid.stayflow.billing.adapter.outbound.persistence.JdbcPaymentRepository
import com.diid.stayflow.billing.adapter.outbound.transaction.SpringBillingUnitOfWork
import com.diid.stayflow.billing.application.port.inbound.AdjustFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.CancelFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.CloseFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.FindReceivablePartiesUseCase
import com.diid.stayflow.billing.application.port.inbound.OpenFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioBalanceUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioLinesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioMovementsUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadOpenFoliosUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadPostedRevenueFactsUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadRoomFeesUseCase
import com.diid.stayflow.billing.application.port.inbound.RecordGuestOrderPaymentUseCase
import com.diid.stayflow.billing.application.port.inbound.RecordPaymentUseCase
import com.diid.stayflow.billing.application.port.inbound.RefundPaymentUseCase
import com.diid.stayflow.billing.application.port.inbound.ReinstateFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceCheckoutChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceRoomChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReverseCheckInChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.TransferClosedBalanceUseCase
import com.diid.stayflow.billing.application.port.inbound.TransferToReceivableUseCase
import com.diid.stayflow.billing.application.port.inbound.UpdateServiceChargeUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingAccommodations
import com.diid.stayflow.billing.application.port.outbound.BillingAdjustmentRequests
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingAuthorization
import com.diid.stayflow.billing.application.port.outbound.BillingBookings
import com.diid.stayflow.billing.application.port.outbound.BillingCashBook
import com.diid.stayflow.billing.application.port.outbound.BillingGuestContacts
import com.diid.stayflow.billing.application.port.outbound.BillingHolds
import com.diid.stayflow.billing.application.port.outbound.BillingIdentity
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.port.outbound.BillingRefundMail
import com.diid.stayflow.billing.application.port.outbound.BillingRefundNoticeFailures
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.application.service.AdjustFolioService
import com.diid.stayflow.billing.application.service.BillingAccess
import com.diid.stayflow.billing.application.service.BookingChargeScopes
import com.diid.stayflow.billing.application.service.CancelFolioService
import com.diid.stayflow.billing.application.service.CloseFolioService
import com.diid.stayflow.billing.application.service.FindReceivablePartiesService
import com.diid.stayflow.billing.application.service.FolioAccounts
import com.diid.stayflow.billing.application.service.FolioClosure
import com.diid.stayflow.billing.application.service.FolioLedger
import com.diid.stayflow.billing.application.service.OpenFolioService
import com.diid.stayflow.billing.application.service.PaymentDesk
import com.diid.stayflow.billing.application.service.PostChargeService
import com.diid.stayflow.billing.application.service.ReadFolioBalanceService
import com.diid.stayflow.billing.application.service.ReadFolioLinesService
import com.diid.stayflow.billing.application.service.ReadFolioMovementsService
import com.diid.stayflow.billing.application.service.ReadFolioService
import com.diid.stayflow.billing.application.service.ReadOpenFoliosService
import com.diid.stayflow.billing.application.service.ReadPostedRevenueFactsService
import com.diid.stayflow.billing.application.service.ReadRoomFeesService
import com.diid.stayflow.billing.application.service.RecordGuestOrderPaymentService
import com.diid.stayflow.billing.application.service.RecordPaymentService
import com.diid.stayflow.billing.application.service.RefundNotices
import com.diid.stayflow.billing.application.service.RefundPaymentService
import com.diid.stayflow.billing.application.service.ReinstateFolioService
import com.diid.stayflow.billing.application.service.ReplaceCheckoutChargesService
import com.diid.stayflow.billing.application.service.ReplaceRoomChargesService
import com.diid.stayflow.billing.application.service.ReservationFolios
import com.diid.stayflow.billing.application.service.ReverseCheckInChargesService
import com.diid.stayflow.billing.application.service.TransferClosedBalanceService
import com.diid.stayflow.billing.application.service.TransferToReceivableService
import com.diid.stayflow.billing.application.service.UpdateServiceChargeService
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.FolioTransferRepository
import com.diid.stayflow.billing.domain.port.outbound.PaymentRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import com.diid.stayflow.billing.domain.service.BillingPolicy
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class BillingBeans {
    @Bean fun billingRequestLedger(jdbc: JdbcTemplate): BillingAdjustmentRequests = JdbcBillingAdjustmentRequests(jdbc)

    @Bean fun billingUnitOfWork(manager: PlatformTransactionManager): BillingUnitOfWork = SpringBillingUnitOfWork(manager)

    @Bean fun billingLocks(jdbc: JdbcTemplate): BillingLocks = JdbcBillingLocks(jdbc)

    @Bean fun folioRepository(jdbc: JdbcTemplate): FolioRepository = JdbcFolioRepository(jdbc)

    @Bean fun paymentRepository(jdbc: JdbcTemplate): PaymentRepository = JdbcPaymentRepository(jdbc)

    @Bean fun billingPolicy() = BillingPolicy()

    @Bean fun billingAccess(
        identity: BillingIdentity,
        authorization: BillingAuthorization,
        accommodations: BillingAccommodations,
        clock: Clock,
    ) = BillingAccess(identity, authorization, accommodations, clock)

    @Bean fun folioLedger(
        folios: FolioRepository,
        payments: PaymentRepository,
        members: ReservationFolioRepository,
        transfers: FolioTransferRepository,
    ) = FolioLedger(folios, payments, transfers)

    @Bean fun paymentDesk(
        locks: BillingLocks,
        ledger: FolioLedger,
        folios: FolioRepository,
        payments: PaymentRepository,
        bookings: BillingBookings,
        holds: BillingHolds,
        cash: BillingCashBook,
        receivables: BillingReceivables,
        policy: BillingPolicy,
        closure: FolioClosure,
        reservations: ReservationFolios,
    ) = PaymentDesk(locks, ledger, folios, payments, bookings, holds, cash, receivables, policy, closure, reservations)

    @Bean fun readFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        receivables: BillingReceivables,
        accounts: ReservationFolios,
    ): ReadFolioUseCase = ReadFolioService(work, access, ledger, receivables, accounts)

    @Bean fun adjustFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        bookings: BillingBookings,
        policy: BillingPolicy,
        vatRates: BillingVatRates,
        requests: BillingAdjustmentRequests,
        locks: BillingLocks,
        audit: BillingAudit,
        reservations: ReservationFolios,
        accounts: FolioAccounts,
        chargeScopes: BookingChargeScopes,
        closure: FolioClosure,
    ): AdjustFolioService =
        AdjustFolioService(
            work,
            access,
            ledger,
            folios,
            bookings,
            policy,
            vatRates,
            requests,
            locks,
            audit,
            reservations,
            accounts,
            chargeScopes,
            closure,
        )

    @Bean fun recordGuestOrderPayment(
        work: BillingUnitOfWork,
        access: BillingAccess,
        desk: PaymentDesk,
        reservations: ReservationFolios,
        accounts: FolioAccounts,
        locks: BillingLocks,
    ): RecordGuestOrderPaymentUseCase = RecordGuestOrderPaymentService(work, access, desk, reservations, accounts, locks)

    @Bean fun recordPayment(
        work: BillingUnitOfWork,
        access: BillingAccess,
        desk: PaymentDesk,
        audit: BillingAudit,
    ): RecordPaymentUseCase = RecordPaymentService(work, access, desk, audit)

    @Bean fun refundPayment(
        work: BillingUnitOfWork,
        access: BillingAccess,
        desk: PaymentDesk,
        audit: BillingAudit,
        notices: RefundNotices,
    ): RefundPaymentUseCase = RefundPaymentService(work, access, desk, audit, notices)

    @Bean fun billingRefundMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
    ): BillingRefundMail = EmailBillingRefundMail(mailer, notices)

    @Bean fun refundNotices(
        contacts: BillingGuestContacts,
        mail: BillingRefundMail,
        failures: BillingRefundNoticeFailures,
    ) = RefundNotices(contacts, mail, failures)

    @Bean fun billingRefundNoticeFailures(): BillingRefundNoticeFailures = LoggingBillingRefundNoticeFailures()

    @Bean fun transferToReceivable(
        work: BillingUnitOfWork,
        access: BillingAccess,
        desk: PaymentDesk,
        audit: BillingAudit,
    ): TransferToReceivableUseCase = TransferToReceivableService(work, access, desk, audit)

    @Bean fun transferClosedBalance(
        work: BillingUnitOfWork,
        access: BillingAccess,
        desk: PaymentDesk,
        audit: BillingAudit,
    ): TransferClosedBalanceUseCase = TransferClosedBalanceService(work, access, desk, audit)

    @Bean fun findReceivableParties(
        work: BillingUnitOfWork,
        access: BillingAccess,
        receivables: BillingReceivables,
    ): FindReceivablePartiesUseCase = FindReceivablePartiesService(work, access, receivables)

    @Bean fun openFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        locks: BillingLocks,
    ): OpenFolioUseCase = OpenFolioService(work, access, ledger, folios, locks)

    @Bean fun replaceRoomCharges(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        members: ReservationFolioRepository,
        stays: BillingStays,
        vatRates: BillingVatRates,
        accounts: ReservationFolios,
        chargeScopes: BookingChargeScopes,
    ): ReplaceRoomChargesService = ReplaceRoomChargesService(work, access, ledger, folios, members, stays, vatRates, accounts, chargeScopes)

    @Bean fun replaceCheckoutCharges(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        vatRates: BillingVatRates,
        reservations: ReservationFolios,
        chargeScopes: BookingChargeScopes,
    ): ReplaceCheckoutChargesUseCase = ReplaceCheckoutChargesService(work, access, ledger, folios, vatRates, reservations, chargeScopes)

    @Bean fun postCharge(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        vatRates: BillingVatRates,
        reservations: ReservationFolios,
    ): PostChargeUseCase = PostChargeService(work, access, ledger, folios, vatRates, reservations)

    @Bean fun updateServiceCharge(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        vatRates: BillingVatRates,
        reservations: ReservationFolios,
    ): UpdateServiceChargeUseCase = UpdateServiceChargeService(work, access, ledger, folios, vatRates, reservations)

    @Bean fun readFolioBalance(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
    ): ReadFolioBalanceUseCase = ReadFolioBalanceService(work, access, ledger)

    @Bean fun readOpenFolios(
        work: BillingUnitOfWork,
        access: BillingAccess,
        folios: FolioRepository,
        members: ReservationFolioRepository,
        ledger: FolioLedger,
    ): ReadOpenFoliosUseCase = ReadOpenFoliosService(work, access, folios, members, ledger)

    @Bean fun readFolioMovements(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        payments: PaymentRepository,
        reservations: ReservationFolios,
    ): ReadFolioMovementsUseCase = ReadFolioMovementsService(work, access, ledger, payments, reservations)

    @Bean fun readFolioLines(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
    ): ReadFolioLinesUseCase = ReadFolioLinesService(work, access, ledger)

    @Bean fun closeFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        closure: FolioClosure,
    ): CloseFolioUseCase = CloseFolioService(work, access, ledger, folios, closure)

    @Bean fun cancelFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        policy: BillingPolicy,
        reservations: ReservationFolios,
        chargeScopes: BookingChargeScopes,
        closure: FolioClosure,
    ): CancelFolioUseCase = CancelFolioService(work, access, ledger, folios, policy, reservations, chargeScopes, closure)

    @Bean fun readRoomFees(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        policy: BillingPolicy,
        chargeScopes: BookingChargeScopes,
        reservations: ReservationFolios,
    ): ReadRoomFeesUseCase = ReadRoomFeesService(work, access, ledger, policy, chargeScopes, reservations)

    @Bean fun reinstateFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        policy: BillingPolicy,
        reservations: ReservationFolios,
        chargeScopes: BookingChargeScopes,
        desk: PaymentDesk,
        audit: BillingAudit,
    ): ReinstateFolioUseCase = ReinstateFolioService(work, access, ledger, folios, policy, reservations, chargeScopes, desk, audit)

    @Bean fun reverseCheckInCharges(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        folios: FolioRepository,
        policy: BillingPolicy,
        reservations: ReservationFolios,
        chargeScopes: BookingChargeScopes,
    ): ReverseCheckInChargesUseCase = ReverseCheckInChargesService(work, access, ledger, folios, policy, reservations, chargeScopes)

    @Bean fun readPostedRevenueFacts(
        work: BillingUnitOfWork,
        access: BillingAccess,
        folios: FolioRepository,
        stays: BillingStays,
    ): ReadPostedRevenueFactsUseCase = ReadPostedRevenueFactsService(work, access, folios, stays)
}
