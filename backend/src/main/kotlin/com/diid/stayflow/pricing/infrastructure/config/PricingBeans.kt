package com.diid.stayflow.pricing.infrastructure.config

import com.diid.stayflow.pricing.adapter.outbound.persistence.JdbcRoomTypeRateRepository
import com.diid.stayflow.pricing.adapter.outbound.persistence.JdbcSeasonalPriceRuleRepository
import com.diid.stayflow.pricing.adapter.outbound.persistence.JdbcVoucherRepository
import com.diid.stayflow.pricing.adapter.outbound.persistence.JdbcVoucherUsageFactsReader
import com.diid.stayflow.pricing.adapter.outbound.transaction.SpringPricingUnitOfWork
import com.diid.stayflow.pricing.application.port.inbound.ReadVoucherUsageFactsUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingAudit
import com.diid.stayflow.pricing.application.port.outbound.PricingAuthorization
import com.diid.stayflow.pricing.application.port.outbound.PricingPolicies
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.port.outbound.PricingVatRates
import com.diid.stayflow.pricing.application.port.outbound.VoucherUsageFactsReader
import com.diid.stayflow.pricing.application.service.CreateSeasonService
import com.diid.stayflow.pricing.application.service.CreateVoucherService
import com.diid.stayflow.pricing.application.service.DeleteSeasonService
import com.diid.stayflow.pricing.application.service.ListRoomTypeRatesService
import com.diid.stayflow.pricing.application.service.ListSeasonsService
import com.diid.stayflow.pricing.application.service.ListVouchersService
import com.diid.stayflow.pricing.application.service.PreviewStayQuoteService
import com.diid.stayflow.pricing.application.service.PricingAccess
import com.diid.stayflow.pricing.application.service.QuoteEarlyCheckInService
import com.diid.stayflow.pricing.application.service.QuoteLateCheckOutService
import com.diid.stayflow.pricing.application.service.QuoteStayService
import com.diid.stayflow.pricing.application.service.ReadVoucherUsageFactsService
import com.diid.stayflow.pricing.application.service.RedeemVoucherService
import com.diid.stayflow.pricing.application.service.ReleaseVoucherService
import com.diid.stayflow.pricing.application.service.SeasonRoomTypes
import com.diid.stayflow.pricing.application.service.StayQuoting
import com.diid.stayflow.pricing.application.service.UpdateRoomTypeRateService
import com.diid.stayflow.pricing.application.service.UpdateSeasonService
import com.diid.stayflow.pricing.application.service.UpdateVoucherService
import com.diid.stayflow.pricing.domain.port.outbound.RoomTypeRateRepository
import com.diid.stayflow.pricing.domain.port.outbound.SeasonalPriceRuleRepository
import com.diid.stayflow.pricing.domain.port.outbound.VoucherRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class PricingBeans {
    @Bean fun roomTypeRateRepository(jdbc: JdbcTemplate): RoomTypeRateRepository = JdbcRoomTypeRateRepository(jdbc)

    @Bean fun seasonalPriceRuleRepository(jdbc: JdbcTemplate): SeasonalPriceRuleRepository = JdbcSeasonalPriceRuleRepository(jdbc)

    @Bean fun voucherRepository(jdbc: JdbcTemplate): VoucherRepository = JdbcVoucherRepository(jdbc)

    @Bean fun voucherUsageFactsReader(jdbc: JdbcTemplate): VoucherUsageFactsReader = JdbcVoucherUsageFactsReader(jdbc)

    @Bean fun pricingUnitOfWork(manager: PlatformTransactionManager): PricingUnitOfWork = SpringPricingUnitOfWork(manager)

    @Bean fun pricingAccess(authorization: PricingAuthorization) = PricingAccess(authorization)

    @Bean fun seasonRoomTypes(properties: PricingProperties) = SeasonRoomTypes(properties)

    @Bean fun stayQuoting(
        rates: RoomTypeRateRepository,
        seasons: SeasonalPriceRuleRepository,
        vouchers: VoucherRepository,
        properties: PricingProperties,
        policies: PricingPolicies,
        vatRates: PricingVatRates,
        clock: Clock,
    ) = StayQuoting(rates, seasons, vouchers, properties, policies, vatRates, clock)

    @Bean fun listRoomTypeRates(
        work: PricingUnitOfWork,
        access: PricingAccess,
        properties: PricingProperties,
        rates: RoomTypeRateRepository,
    ) = ListRoomTypeRatesService(work, access, properties, rates)

    @Bean fun updateRoomTypeRate(
        work: PricingUnitOfWork,
        access: PricingAccess,
        properties: PricingProperties,
        rates: RoomTypeRateRepository,
        clock: Clock,
        audit: PricingAudit,
    ) = UpdateRoomTypeRateService(work, access, properties, rates, clock, audit)

    @Bean fun listSeasons(
        work: PricingUnitOfWork,
        access: PricingAccess,
        seasons: SeasonalPriceRuleRepository,
    ) = ListSeasonsService(work, access, seasons)

    @Bean fun createSeason(
        work: PricingUnitOfWork,
        access: PricingAccess,
        roomTypes: SeasonRoomTypes,
        seasons: SeasonalPriceRuleRepository,
        clock: Clock,
        audit: PricingAudit,
    ) = CreateSeasonService(work, access, roomTypes, seasons, clock, audit)

    @Bean fun updateSeason(
        work: PricingUnitOfWork,
        access: PricingAccess,
        roomTypes: SeasonRoomTypes,
        seasons: SeasonalPriceRuleRepository,
        clock: Clock,
        audit: PricingAudit,
    ) = UpdateSeasonService(work, access, roomTypes, seasons, clock, audit)

    @Bean fun deleteSeason(
        work: PricingUnitOfWork,
        access: PricingAccess,
        seasons: SeasonalPriceRuleRepository,
        clock: Clock,
        audit: PricingAudit,
    ) = DeleteSeasonService(work, access, seasons, clock, audit)

    @Bean fun listVouchers(
        work: PricingUnitOfWork,
        access: PricingAccess,
        vouchers: VoucherRepository,
    ) = ListVouchersService(work, access, vouchers)

    @Bean fun createVoucher(
        work: PricingUnitOfWork,
        access: PricingAccess,
        properties: PricingProperties,
        vouchers: VoucherRepository,
        clock: Clock,
        audit: PricingAudit,
    ) = CreateVoucherService(work, access, properties, vouchers, clock, audit)

    @Bean fun updateVoucher(
        work: PricingUnitOfWork,
        access: PricingAccess,
        vouchers: VoucherRepository,
        clock: Clock,
        audit: PricingAudit,
    ) = UpdateVoucherService(work, access, vouchers, clock, audit)

    @Bean fun previewStayQuote(
        work: PricingUnitOfWork,
        access: PricingAccess,
        quoting: StayQuoting,
        properties: PricingProperties,
    ) = PreviewStayQuoteService(work, access, quoting, properties)

    @Bean fun quoteStay(
        work: PricingUnitOfWork,
        quoting: StayQuoting,
    ) = QuoteStayService(work, quoting)

    @Bean fun redeemVoucher(
        work: PricingUnitOfWork,
        vouchers: VoucherRepository,
        clock: Clock,
    ) = RedeemVoucherService(work, vouchers, clock)

    @Bean fun releaseVoucher(
        work: PricingUnitOfWork,
        vouchers: VoucherRepository,
        clock: Clock,
    ) = ReleaseVoucherService(work, vouchers, clock)

    @Bean fun quoteEarlyCheckIn(
        work: PricingUnitOfWork,
        policies: PricingPolicies,
        properties: PricingProperties,
        quoting: StayQuoting,
    ) = QuoteEarlyCheckInService(work, policies, properties, quoting)

    @Bean fun quoteLateCheckOut(
        work: PricingUnitOfWork,
        policies: PricingPolicies,
        quoting: StayQuoting,
        properties: PricingProperties,
    ) = QuoteLateCheckOutService(work, policies, quoting, properties)

    @Bean fun readVoucherUsageFacts(
        work: PricingUnitOfWork,
        properties: PricingProperties,
        vouchers: VoucherUsageFactsReader,
    ): ReadVoucherUsageFactsUseCase = ReadVoucherUsageFactsService(work, properties, vouchers)
}
