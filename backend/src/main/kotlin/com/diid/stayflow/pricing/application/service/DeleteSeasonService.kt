package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.command.DeleteSeasonCommand
import com.diid.stayflow.pricing.application.port.inbound.DeleteSeasonUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingAudit
import com.diid.stayflow.pricing.application.port.outbound.PricingAuditEvent
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.result.SeasonResult
import com.diid.stayflow.pricing.domain.exception.missing
import com.diid.stayflow.pricing.domain.port.outbound.SeasonalPriceRuleRepository

/** Hard delete is safe: bookings keep the prices they were quoted. */
class DeleteSeasonService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val seasons: SeasonalPriceRuleRepository,
    private val clock: java.time.Clock,
    private val audit: PricingAudit,
) : DeleteSeasonUseCase {
    override fun execute(command: DeleteSeasonCommand): SeasonResult =
        pricingOperation {
            work.execute {
                access.require(command.actor, command.accommodationId, "pricing.season.delete")
                requireId(command.seasonId, "seasonId")
                val rule = seasons.find(command.accommodationId, command.seasonId, lock = true) ?: missing()
                seasons.delete(rule)
                audit.record(
                    PricingAuditEvent(
                        command.accommodationId,
                        "pricing.season.deleted",
                        command.actor.type,
                        command.actor.id,
                        "season",
                        rule.id,
                        clock.instant(),
                        before = rule.auditSnapshot(),
                        after = emptyMap(),
                    ),
                )
                rule.result()
            }
        }
}
