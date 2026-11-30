package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.command.UpdateRoomTypeRateCommand
import com.diid.stayflow.pricing.application.port.inbound.UpdateRoomTypeRateUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingAudit
import com.diid.stayflow.pricing.application.port.outbound.PricingAuditEvent
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.result.RoomTypeRateResult
import com.diid.stayflow.pricing.domain.exception.missing
import com.diid.stayflow.pricing.domain.model.RoomRatePrices
import com.diid.stayflow.pricing.domain.model.RoomTypeRate
import com.diid.stayflow.pricing.domain.port.outbound.RoomTypeRateRepository
import java.time.Clock
import java.util.UUID

/** Creates or replaces the four prices of one room type of the accommodation. */
class UpdateRoomTypeRateService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val properties: PricingProperties,
    private val rates: RoomTypeRateRepository,
    private val clock: Clock,
    private val audit: PricingAudit,
) : UpdateRoomTypeRateUseCase {
    override fun execute(command: UpdateRoomTypeRateCommand): RoomTypeRateResult =
        pricingOperation {
            work.execute {
                access.require(command.actor, command.accommodationId, "pricing.rate.update")
                val type = properties.roomTypes(command.accommodationId).firstOrNull { it.id == command.roomTypeId } ?: missing()
                val prices = RoomRatePrices(command.priceDay, command.priceFirstHour, command.priceExtraHour, command.priceOvernight)
                val now = clock.instant()
                val current = rates.find(command.accommodationId, type.id, lock = true)
                val rate =
                    current?.reprice(prices, now)
                        ?: RoomTypeRate.create(UUID.randomUUID().toString(), command.accommodationId, type.id, prices, now)
                rates.save(rate)
                audit.record(
                    PricingAuditEvent(
                        command.accommodationId,
                        "pricing.rate.updated",
                        command.actor.type,
                        command.actor.id,
                        "room_type_rate",
                        rate.id,
                        now,
                        before = current?.auditSnapshot().orEmpty(),
                        after = rate.auditSnapshot(),
                        links =
                            mapOf("room_type" to type.id),
                    ),
                )
                rate.result(type)
            }
        }
}
