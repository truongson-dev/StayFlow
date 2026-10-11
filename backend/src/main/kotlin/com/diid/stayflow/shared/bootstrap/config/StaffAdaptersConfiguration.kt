package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ChangeLoginEmailUseCase
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.CreateStaffCredentialUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RevokeStaffSessionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.InitializeStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.PreviewInitialStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessBatchUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.staff.adapter.outbound.crosscontext.AuthenticationStaffActionAdapter
import com.diid.stayflow.staff.adapter.outbound.crosscontext.AuthenticationStaffCredentialsAdapter
import com.diid.stayflow.staff.adapter.outbound.crosscontext.AuthenticationStaffIdentityAdapter
import com.diid.stayflow.staff.adapter.outbound.crosscontext.AuthenticationStaffSessionsAdapter
import com.diid.stayflow.staff.adapter.outbound.crosscontext.AuthorizationStaffAdapter
import com.diid.stayflow.staff.adapter.outbound.crosscontext.AuthorizationStaffRoleAdapter
import com.diid.stayflow.staff.adapter.outbound.crosscontext.HotelStaffAuditAdapter
import com.diid.stayflow.staff.adapter.outbound.crosscontext.PropertyStaffAccommodationAdapter
import com.diid.stayflow.staff.application.port.outbound.StaffAccommodation
import com.diid.stayflow.staff.application.port.outbound.StaffActionVerification
import com.diid.stayflow.staff.application.port.outbound.StaffAudit
import com.diid.stayflow.staff.application.port.outbound.StaffAuthorization
import com.diid.stayflow.staff.application.port.outbound.StaffCredentials
import com.diid.stayflow.staff.application.port.outbound.StaffIdentity
import com.diid.stayflow.staff.application.port.outbound.StaffRoleDirectory
import com.diid.stayflow.staff.application.port.outbound.StaffSessions
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class StaffAdaptersConfiguration {
    @Bean fun staffAudit(
        audit: RecordAuditEventUseCase,
        actors: ReadActorContextUseCase,
    ): StaffAudit = HotelStaffAuditAdapter(audit, actors)

    @Bean fun staffRoleDirectory(snapshots: ReadStaffAccessBatchUseCase): StaffRoleDirectory = AuthorizationStaffRoleAdapter(snapshots)

    @Bean fun staffIdentity(
        current: ReadCurrentIdentityUseCase,
        contexts: ReadActorContextUseCase,
        locks: com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase,
    ): StaffIdentity = AuthenticationStaffIdentityAdapter(current, contexts, locks)

    @Bean fun staffCredentials(
        create: CreateStaffCredentialUseCase,
        change: ChangeLoginEmailUseCase,
    ): StaffCredentials = AuthenticationStaffCredentialsAdapter(create, change)

    @Bean fun staffSessions(revoke: RevokeStaffSessionsUseCase): StaffSessions = AuthenticationStaffSessionsAdapter(revoke)

    @Bean fun staffActionVerification(
        request: RequestActionVerificationUseCase,
        consume: ConsumeActionVerificationUseCase,
    ): StaffActionVerification = AuthenticationStaffActionAdapter(request, consume)

    @Bean fun staffAuthorization(
        authorize: AuthorizeActionUseCase,
        preview: PreviewInitialStaffAccessUseCase,
        initialize: InitializeStaffAccessUseCase,
    ): StaffAuthorization = AuthorizationStaffAdapter(authorize, preview, initialize)

    @Bean fun staffAccommodation(read: ReadAccommodationContextUseCase): StaffAccommodation = PropertyStaffAccommodationAdapter(read)
}
