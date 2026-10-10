package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRevokePermissionsVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRevokePermissionsUseCase
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.AuthenticationActionVerificationAdapter
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.AuthenticationActorContextAdapter
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.AuthenticationAdminIdentityAdapter
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.AuthenticationCurrentActorAdapter
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.HotelAuthorizationAuditAdapter
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.PropertyContextAdapter
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.StaffDutyAdapter
import com.diid.stayflow.authorization.application.port.outbound.ActionVerification
import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.application.port.outbound.AdminIdentity
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationAudit
import com.diid.stayflow.authorization.application.port.outbound.CurrentActorReader
import com.diid.stayflow.authorization.application.port.outbound.PropertyContextReader
import com.diid.stayflow.authorization.application.port.outbound.StaffDutyReader
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadWorkShiftContextUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** Composition root only; cross-domain data mapping remains in the consuming application's adapters. */
@Configuration(proxyBeanMethods = false)
class AuthorizationAdaptersConfiguration {
    @Bean fun authorizationAudit(
        audit: RecordAuditEventUseCase,
        actors: ReadActorContextUseCase,
    ): AuthorizationAudit = HotelAuthorizationAuditAdapter(audit, actors)

    @Bean fun adminIdentity(
        current: ReadCurrentIdentityUseCase,
        accounts: ReadActorContextUseCase,
        members: com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase,
        locks: com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase,
    ): AdminIdentity = AuthenticationAdminIdentityAdapter(current, accounts, locks, members)

    @Bean fun authorizationActorContext(reader: ReadActorContextUseCase): ActorContextReader = AuthenticationActorContextAdapter(reader)

    @Bean fun authorizationCurrentActor(reader: ReadCurrentIdentityUseCase): CurrentActorReader = AuthenticationCurrentActorAdapter(reader)

    @Bean fun authorizationPropertyContext(reader: ReadAccommodationContextUseCase): PropertyContextReader = PropertyContextAdapter(reader)

    @Bean fun authorizationStaffDuty(
        shifts: ReadWorkShiftContextUseCase,
        clock: Clock,
    ): StaffDutyReader = StaffDutyAdapter(shifts, clock)

    @Bean fun authorizationActionVerification(
        request: RequestActionVerificationUseCase,
        consume: ConsumeActionVerificationUseCase,
        requestRevoke: RequestRevokePermissionsVerificationUseCase,
        verifyRevoke: VerifyRevokePermissionsUseCase,
    ): ActionVerification = AuthenticationActionVerificationAdapter(request, consume, requestRevoke, verifyRevoke)
}
