package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.command.CreateSeasonCommand
import com.diid.stayflow.pricing.application.port.inbound.CreateSeasonUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingAudit
import com.diid.stayflow.pricing.application.port.outbound.PricingAuditEvent
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.result.SeasonResult
import com.diid.stayflow.pricing.domain.model.SeasonalPriceRule
import com.diid.stayflow.pricing.domain.port.outbound.SeasonalPriceRuleRepository
import java.time.Clock
import java.util.UUID

class CreateSeasonService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val roomTypes: SeasonRoomTypes,
    private val seasons: SeasonalPriceRuleRepository,
    private val clock: Clock,
    private val audit: PricingAudit,
) : CreateSeasonUseCase {
    override fun execute(command: CreateSeasonCommand): SeasonResult =
        pricingOperation {
            work.execute {
                access.require(command.actor, command.accommodationId, "pricing.season.create")
                roomTypes.require(command.accommodationId, command.roomTypeId)
                val rule =
                    SeasonalPriceRule.create(
                        UUID.randomUUID().toString(),
                        command.accommodationId,
                        command.name,
                        command.roomTypeId,
                        command.fromDate,
                        command.toDate,
                        command.deltaPct,
                        command.isActive,
                        clock.instant(),
                    )
                seasons.save(rule)
                audit.record(
                    PricingAuditEvent(
                        command.accommodationId,
                        "pricing.season.created",
                        command.actor.type,
                        command.actor.id,
                        "season",
                        rule.id,
                        rule.updatedAt,
                        before = emptyMap(),
                        after = rule.auditSnapshot(),
                    ),
                )
                rule.result()
            }
        }
}
