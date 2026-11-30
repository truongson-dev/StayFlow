package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.command.UpdateSeasonCommand
import com.diid.stayflow.pricing.application.port.inbound.UpdateSeasonUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingAudit
import com.diid.stayflow.pricing.application.port.outbound.PricingAuditEvent
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.result.SeasonResult
import com.diid.stayflow.pricing.domain.exception.missing
import com.diid.stayflow.pricing.domain.port.outbound.SeasonalPriceRuleRepository
import java.time.Clock

/** Partial update: absent fields keep their value; `roomTypeId: null` widens the rule to every room type. */
class UpdateSeasonService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val roomTypes: SeasonRoomTypes,
    private val seasons: SeasonalPriceRuleRepository,
    private val clock: Clock,
    private val audit: PricingAudit,
) : UpdateSeasonUseCase {
    override fun execute(command: UpdateSeasonCommand): SeasonResult =
        pricingOperation {
            work.execute {
                access.require(command.actor, command.accommodationId, "pricing.season.update")
                requireId(command.seasonId, "seasonId")
                val current = seasons.find(command.accommodationId, command.seasonId, lock = true) ?: missing()
                val roomTypeId = command.roomTypeId.orCurrent(current.roomTypeId)
                if (command.roomTypeId != null) roomTypes.require(command.accommodationId, roomTypeId)
                val revised =
                    current.revise(
                        command.name ?: current.name,
                        roomTypeId,
                        command.fromDate ?: current.fromDate,
                        command.toDate ?: current.toDate,
                        command.deltaPct ?: current.deltaPct,
                        command.isActive ?: current.isActive,
                        clock.instant(),
                    )
                seasons.save(revised)
                audit.record(
                    PricingAuditEvent(
                        command.accommodationId,
                        "pricing.season.updated",
                        command.actor.type,
                        command.actor.id,
                        "season",
                        revised.id,
                        revised.updatedAt,
                        before = current.auditSnapshot(),
                        after = revised.auditSnapshot(),
                    ),
                )
                revised.result()
            }
        }
}
