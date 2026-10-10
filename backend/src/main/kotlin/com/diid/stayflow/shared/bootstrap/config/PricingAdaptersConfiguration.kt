package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.pricing.adapter.outbound.crosscontext.AuthenticationIdentityAdapter
import com.diid.stayflow.pricing.adapter.outbound.crosscontext.AuthorizationPermissionAdapter
import com.diid.stayflow.pricing.adapter.outbound.crosscontext.ConfigurationPolicyAdapter
import com.diid.stayflow.pricing.adapter.outbound.crosscontext.ConfigurationVatAdapter
import com.diid.stayflow.pricing.adapter.outbound.crosscontext.HotelPricingAuditAdapter
import com.diid.stayflow.pricing.adapter.outbound.crosscontext.PropertyContextAdapter
import com.diid.stayflow.pricing.application.port.outbound.PricingAudit
import com.diid.stayflow.pricing.application.port.outbound.PricingAuthorization
import com.diid.stayflow.pricing.application.port.outbound.PricingIdentity
import com.diid.stayflow.pricing.application.port.outbound.PricingPolicies
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingVatRates
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class PricingAdaptersConfiguration {
    @Bean fun pricingAudit(
        audit: RecordAuditEventUseCase,
        roomTypes: ReadRoomTypeFactsUseCase,
    ): PricingAudit = HotelPricingAuditAdapter(audit, roomTypes)

    @Bean fun pricingIdentity(identities: ReadCurrentIdentityUseCase): PricingIdentity = AuthenticationIdentityAdapter(identities)

    @Bean fun pricingAuthorization(authorize: AuthorizeActionUseCase): PricingAuthorization = AuthorizationPermissionAdapter(authorize)

    @Bean fun pricingProperties(
        accommodations: ReadAccommodationContextUseCase,
        roomTypes: ReadRoomTypeFactsUseCase,
        modes: ReadAccommodationPmsModeUseCase,
    ): PricingProperties = PropertyContextAdapter(accommodations, roomTypes, modes)

    @Bean fun pricingPolicies(policies: ReadPmsPoliciesUseCase): PricingPolicies = ConfigurationPolicyAdapter(policies)

    @Bean fun pricingVatRates(policies: ReadPmsPoliciesUseCase): PricingVatRates = ConfigurationVatAdapter(policies)
}
