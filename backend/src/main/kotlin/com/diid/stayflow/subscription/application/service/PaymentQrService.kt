package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.command.SavePaymentQrCommand
import com.diid.stayflow.subscription.application.port.inbound.ManagePaymentQrUseCase
import com.diid.stayflow.subscription.application.port.inbound.ReadPaymentQrUseCase
import com.diid.stayflow.subscription.application.port.outbound.PaymentQrImageNormalizer
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.result.PaymentQrResult
import com.diid.stayflow.subscription.domain.exception.invalid
import com.diid.stayflow.subscription.domain.model.PaymentQr
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.time.Clock
import java.util.UUID

class PaymentQrService(
    private val work: SubscriptionUnitOfWork,
    private val access: SubscriptionAccess,
    private val repository: SubscriptionRepository,
    private val images: PaymentQrImageNormalizer,
    private val clock: Clock,
) : ReadPaymentQrUseCase,
    ManagePaymentQrUseCase {
    override fun scopes(
        page: Int,
        size: Int,
    ) = work.execute {
        if (page < 0 || size !in 1..100 || page.toLong() * size > Int.MAX_VALUE) invalid("Invalid pagination")
        access.qrScopes(access.current(), page * size, size)
    }

    override fun read(agencyId: String?) =
        work.execute {
            access.requireQrRead(access.current(), agencyId)
            repository.qr(PaymentQr.scope(agencyId))?.let(::result)
        }

    override fun forProperty(accommodationId: String) =
        work.execute {
            val agencyId = access.propertyAgency(access.current(), accommodationId)
            // Never silently substitute a different bank account when an Agency's QR is missing.
            repository.qr(PaymentQr.scope(agencyId))?.let(::result)
        }

    override fun save(command: SavePaymentQrCommand) =
        work.execute {
            access.requireQrManagement(access.current(), command.agencyId)
            if (command.expectedRevision != null) revision(command.expectedRevision)
            val qr =
                PaymentQr(
                    PaymentQr.scope(command.agencyId),
                    command.agencyId,
                    command.label.trim(),
                    images.normalize(command.image),
                    UUID.randomUUID().toString(),
                    clock.instant().truncatedTo(java.time.temporal.ChronoUnit.MICROS),
                )
            repository.saveQr(qr, command.expectedRevision)
            result(qr)
        }

    override fun delete(
        agencyId: String?,
        expectedRevision: String,
    ) = work.execute {
        access.requireQrManagement(access.current(), agencyId)
        revision(expectedRevision)
        repository.deleteQr(PaymentQr.scope(agencyId), expectedRevision)
    }

    private fun revision(value: String) {
        if (!value.matches(Regex("[0-9a-f-]{36}"))) invalid("Invalid QR revision")
    }

    private fun result(qr: PaymentQr) = PaymentQrResult(qr.scope, qr.agencyId, qr.label, qr.png, qr.revision, qr.updatedAt)
}
