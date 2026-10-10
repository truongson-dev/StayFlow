package com.diid.stayflow.authentication.infrastructure.config

import com.diid.stayflow.authentication.application.port.inbound.AdoptGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.port.inbound.ChangeAccountPasswordUseCase
import com.diid.stayflow.authentication.application.port.inbound.ChangeLoginEmailUseCase
import com.diid.stayflow.authentication.application.port.inbound.ChangeOwnerAccountStatusUseCase
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.CreateAgencyCredentialUseCase
import com.diid.stayflow.authentication.application.port.inbound.CreateOwnerAccountUseCase
import com.diid.stayflow.authentication.application.port.inbound.CreateStaffCredentialUseCase
import com.diid.stayflow.authentication.application.port.inbound.ForgotPasswordUseCase
import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminIdsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActiveGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerAccountStatusUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadSignInTimeUseCase
import com.diid.stayflow.authentication.application.port.inbound.RefreshIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestOtpUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestOwnerPasswordResetLinkUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRevokePermissionsVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRoomActivationVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.ResetPasswordByLinkUseCase
import com.diid.stayflow.authentication.application.port.inbound.ResetPasswordUseCase
import com.diid.stayflow.authentication.application.port.inbound.ResolveConsoleAccountsUseCase
import com.diid.stayflow.authentication.application.port.inbound.RevokeAgencySessionsUseCase
import com.diid.stayflow.authentication.application.port.inbound.RevokeGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.port.inbound.RevokeStaffSessionsUseCase
import com.diid.stayflow.authentication.application.port.inbound.SignOutUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyOtpUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRevokePermissionsUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRoomActivationUseCase
import com.diid.stayflow.authentication.application.port.outbound.AccountRoleContexts
import com.diid.stayflow.authentication.application.port.outbound.AccountSecurityMail
import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.application.port.outbound.GuestDeviceSessionRevocations
import com.diid.stayflow.authentication.application.port.outbound.IdentityPermissions
import com.diid.stayflow.authentication.application.port.outbound.IdentityTokens
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.port.outbound.SecretGenerator
import com.diid.stayflow.authentication.application.port.outbound.StaffIdentityProfiles
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.application.service.AdoptGuestDeviceSessionService
import com.diid.stayflow.authentication.application.service.AuthenticateAccessService
import com.diid.stayflow.authentication.application.service.AuthenticateGuestDeviceSessionService
import com.diid.stayflow.authentication.application.service.AuthenticationTransaction
import com.diid.stayflow.authentication.application.service.ChangeAccountPasswordService
import com.diid.stayflow.authentication.application.service.ChangeLoginEmailService
import com.diid.stayflow.authentication.application.service.ChangeOwnerAccountStatusService
import com.diid.stayflow.authentication.application.service.ConsumeActionVerificationService
import com.diid.stayflow.authentication.application.service.CreateAgencyCredentialService
import com.diid.stayflow.authentication.application.service.CreateOwnerAccountService
import com.diid.stayflow.authentication.application.service.CreateStaffCredentialService
import com.diid.stayflow.authentication.application.service.CredentialAuthenticator
import com.diid.stayflow.authentication.application.service.CredentialRotation
import com.diid.stayflow.authentication.application.service.ForgotPasswordService
import com.diid.stayflow.authentication.application.service.GuestDeviceSessions
import com.diid.stayflow.authentication.application.service.ListActiveAdminContactsService
import com.diid.stayflow.authentication.application.service.ListActiveAdminIdsService
import com.diid.stayflow.authentication.application.service.LoginIdentityProvisioning
import com.diid.stayflow.authentication.application.service.OtpChallengeIssuer
import com.diid.stayflow.authentication.application.service.OtpChallengeVerifier
import com.diid.stayflow.authentication.application.service.OwnerAccountAdministration
import com.diid.stayflow.authentication.application.service.OwnerPasswordResetLinks
import com.diid.stayflow.authentication.application.service.ReadActiveGuestDeviceSessionService
import com.diid.stayflow.authentication.application.service.ReadActorContextService
import com.diid.stayflow.authentication.application.service.ReadCurrentIdentityService
import com.diid.stayflow.authentication.application.service.ReadOwnerAccountStatusService
import com.diid.stayflow.authentication.application.service.ReadOwnerContactsService
import com.diid.stayflow.authentication.application.service.ReadSignInTimeService
import com.diid.stayflow.authentication.application.service.RefreshIdentityService
import com.diid.stayflow.authentication.application.service.RequestActionVerificationService
import com.diid.stayflow.authentication.application.service.RequestOtpService
import com.diid.stayflow.authentication.application.service.RequestOwnerPasswordResetLinkService
import com.diid.stayflow.authentication.application.service.RequestRevokePermissionsVerificationService
import com.diid.stayflow.authentication.application.service.RequestRoomActivationVerificationService
import com.diid.stayflow.authentication.application.service.ResetPasswordByLinkService
import com.diid.stayflow.authentication.application.service.ResetPasswordService
import com.diid.stayflow.authentication.application.service.ResolveConsoleAccountsService
import com.diid.stayflow.authentication.application.service.RevokeAgencySessionsService
import com.diid.stayflow.authentication.application.service.RevokeGuestDeviceSessionService
import com.diid.stayflow.authentication.application.service.RevokePermissionsVerificationSession
import com.diid.stayflow.authentication.application.service.RevokeStaffSessionsService
import com.diid.stayflow.authentication.application.service.RoomActivationVerificationSession
import com.diid.stayflow.authentication.application.service.SessionIssuer
import com.diid.stayflow.authentication.application.service.SignInFlow
import com.diid.stayflow.authentication.application.service.SignOutService
import com.diid.stayflow.authentication.application.service.VerifyOtpService
import com.diid.stayflow.authentication.application.service.VerifyRevokePermissionsService
import com.diid.stayflow.authentication.application.service.VerifyRoomActivationService
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.AdminAccountDirectory
import com.diid.stayflow.authentication.domain.port.outbound.GuestAccessRepository
import com.diid.stayflow.authentication.domain.port.outbound.GuestDeviceSessionRepository
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.port.outbound.OwnerAccountStatusRepository
import com.diid.stayflow.authentication.domain.port.outbound.OwnerContactDirectory
import com.diid.stayflow.authentication.domain.port.outbound.OwnerRegistrationRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import com.diid.stayflow.authentication.domain.service.AdminNetworkPolicy
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import com.diid.stayflow.authentication.domain.service.OtpCodeConfigurationPolicy
import com.diid.stayflow.authentication.domain.service.SessionPolicy
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/**
 * Connects independent use cases and shared helpers; application services have no Spring dependency.
 * Exposes use case interfaces so controllers do not depend on service implementations.
 */
@Configuration(proxyBeanMethods = false)
class IdentityApplicationConfiguration {
    @Bean fun lockLoginIdentities(
        identities: LoginIdentityRepository,
        policy: CredentialPolicy,
        work: IdentityUnitOfWork,
    ): com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase =
        com.diid.stayflow.authentication.application.service
            .LockLoginIdentitiesService(identities, policy, work)

    @Bean fun ownerAccountAdministration(
        current: CurrentIdentity,
        accounts: AccountRepository,
    ) = OwnerAccountAdministration(current, accounts)

    @Bean fun readOwnerAccountStatus(
        access: OwnerAccountAdministration,
        transaction: AuthenticationTransaction,
    ): ReadOwnerAccountStatusUseCase = ReadOwnerAccountStatusService(access, transaction)

    @Bean fun changeOwnerAccountStatus(
        access: OwnerAccountAdministration,
        owners: OwnerAccountStatusRepository,
        sessions: RefreshSessionRepository,
        challenges: OtpChallengeRepository,
        mail: AccountSecurityMail,
        transaction: AuthenticationTransaction,
        clock: Clock,
    ): ChangeOwnerAccountStatusUseCase = ChangeOwnerAccountStatusService(access, owners, sessions, challenges, mail, transaction, clock)

    @Bean fun ownerPasswordResetLinks(
        digester: SecretDigester,
        policy: OtpChallengePolicy,
    ) = OwnerPasswordResetLinks(digester, policy)

    @Bean fun requestOwnerPasswordResetLink(
        current: CurrentIdentity,
        accounts: AccountRepository,
        challenges: OtpChallengeRepository,
        generator: SecretGenerator,
        links: OwnerPasswordResetLinks,
        policy: OtpChallengePolicy,
        email: VerificationEmail,
        transaction: AuthenticationTransaction,
        clock: Clock,
    ): RequestOwnerPasswordResetLinkUseCase =
        RequestOwnerPasswordResetLinkService(current, accounts, challenges, generator, links, policy, email, transaction, clock)

    @Bean fun resetPasswordByLink(
        accounts: AccountRepository,
        challenges: OtpChallengeRepository,
        rotation: CredentialRotation,
        links: OwnerPasswordResetLinks,
        passwords: PasswordHasher,
        policy: CredentialPolicy,
        transaction: AuthenticationTransaction,
        clock: Clock,
    ): ResetPasswordByLinkUseCase = ResetPasswordByLinkService(accounts, challenges, rotation, links, passwords, policy, transaction, clock)

    @Bean fun credentialRotation(
        accounts: AccountRepository,
        identities: LoginIdentityRepository,
        sessions: RefreshSessionRepository,
        challenges: OtpChallengeRepository,
        mail: AccountSecurityMail,
    ) = CredentialRotation(accounts, identities, sessions, challenges, mail)

    @Bean fun loginIdentityProvisioning(
        identities: LoginIdentityRepository,
        passwords: PasswordHasher,
    ) = LoginIdentityProvisioning(identities, passwords)

    @Bean fun guestDeviceSessions(
        repository: GuestDeviceSessionRepository,
        guests: GuestAccessRepository,
        digester: SecretDigester,
        clock: Clock,
        revocations: GuestDeviceSessionRevocations,
    ) = GuestDeviceSessions(repository, guests, digester, clock, revocations)

    @Bean fun adoptGuestDeviceSession(
        transaction: AuthenticationTransaction,
        tokens: IdentityTokens,
        generator: SecretGenerator,
        repository: GuestDeviceSessionRepository,
        sessions: GuestDeviceSessions,
        clock: Clock,
    ): AdoptGuestDeviceSessionUseCase =
        AdoptGuestDeviceSessionService(
            transaction,
            tokens,
            generator,
            repository,
            sessions,
            clock,
        )

    @Bean fun authenticateGuestDeviceSession(
        transaction: AuthenticationTransaction,
        sessions: GuestDeviceSessions,
    ): AuthenticateGuestDeviceSessionUseCase = AuthenticateGuestDeviceSessionService(transaction, sessions)

    @Bean fun readActiveGuestDeviceSession(
        transaction: AuthenticationTransaction,
        sessions: GuestDeviceSessions,
    ): ReadActiveGuestDeviceSessionUseCase = ReadActiveGuestDeviceSessionService(transaction, sessions)

    @Bean fun revokeGuestDeviceSession(
        transaction: AuthenticationTransaction,
        sessions: GuestDeviceSessions,
    ): RevokeGuestDeviceSessionUseCase = RevokeGuestDeviceSessionService(transaction, sessions)

    @Bean fun createAgencyCredential(
        provisioning: LoginIdentityProvisioning,
        identities: LoginIdentityRepository,
        policy: CredentialPolicy,
        work: AuthenticationTransaction,
        clock: Clock,
    ): CreateAgencyCredentialUseCase = CreateAgencyCredentialService(provisioning, identities, policy, work, clock)

    @Bean fun changeLoginEmail(
        identities: LoginIdentityRepository,
        policy: CredentialPolicy,
        mail: AccountSecurityMail,
        work: AuthenticationTransaction,
        clock: Clock,
    ): ChangeLoginEmailUseCase = ChangeLoginEmailService(identities, policy, mail, work, clock)

    @Bean fun revokeAgencySessions(
        sessions: RefreshSessionRepository,
        work: AuthenticationTransaction,
        clock: Clock,
    ): RevokeAgencySessionsUseCase = RevokeAgencySessionsService(sessions, work, clock)

    @Bean fun listActiveAdminIds(
        admins: AdminAccountDirectory,
        work: AuthenticationTransaction,
    ): ListActiveAdminIdsUseCase = ListActiveAdminIdsService(admins, work)

    @Bean fun listActiveAdminContacts(
        admins: AdminAccountDirectory,
        work: AuthenticationTransaction,
    ): ListActiveAdminContactsUseCase = ListActiveAdminContactsService(admins, work)

    @Bean fun readOwnerContacts(
        owners: OwnerContactDirectory,
        work: AuthenticationTransaction,
    ): ReadOwnerContactsUseCase = ReadOwnerContactsService(owners, work)

    @Bean fun createOwnerAccount(
        provisioning: LoginIdentityProvisioning,
        registration: OwnerRegistrationRepository,
        policy: CredentialPolicy,
        work: AuthenticationTransaction,
        clock: Clock,
    ): CreateOwnerAccountUseCase = CreateOwnerAccountService(provisioning, registration, policy, work, clock)

    @Bean fun changeAccountPassword(
        current: CurrentIdentity,
        accounts: AccountRepository,
        rotation: CredentialRotation,
        passwords: PasswordHasher,
        policy: CredentialPolicy,
        work: AuthenticationTransaction,
        clock: Clock,
    ): ChangeAccountPasswordUseCase = ChangeAccountPasswordService(current, accounts, rotation, passwords, policy, work, clock)

    @Bean fun credentialPolicy() = CredentialPolicy()

    @Bean fun adminNetworkPolicy() = AdminNetworkPolicy()

    @Bean fun otpChallengePolicy(credentials: CredentialPolicy) = OtpChallengePolicy(credentials)

    @Bean fun sessionPolicy() = SessionPolicy()

    @Bean fun authenticateAccessService(
        transaction: AuthenticationTransaction,
        accounts: AccountRepository,
        guests: GuestAccessRepository,
        sessions: RefreshSessionRepository,
        tokens: IdentityTokens,
        clock: Clock,
        permissions: IdentityPermissions,
        adminNetwork: AdminNetworkPolicy,
    ): AuthenticateAccessUseCase =
        AuthenticateAccessService(transaction, accounts, guests, sessions, tokens, clock, permissions, adminNetwork)

    @Bean fun authenticationTransaction(work: IdentityUnitOfWork): AuthenticationTransaction = AuthenticationTransaction(work)

    @Bean fun credentialAuthenticator(
        accounts: AccountRepository,
        identities: LoginIdentityRepository,
        passwords: PasswordHasher,
        policy: CredentialPolicy,
        adminNetwork: AdminNetworkPolicy,
    ): CredentialAuthenticator = CredentialAuthenticator(accounts, identities, passwords, policy, adminNetwork)

    @Bean fun forgotPasswordService(
        transaction: AuthenticationTransaction,
        accounts: AccountRepository,
        identities: LoginIdentityRepository,
        challenges: OtpChallengeIssuer,
        digester: SecretDigester,
        email: VerificationEmail,
        credentials: CredentialPolicy,
        otp: OtpChallengePolicy,
        clock: Clock,
        adminNetwork: AdminNetworkPolicy,
    ): ForgotPasswordUseCase =
        ForgotPasswordService(transaction, accounts, identities, challenges, digester, email, credentials, otp, clock, adminNetwork)

    @Bean fun otpChallengeIssuer(
        challenges: OtpChallengeRepository,
        generator: SecretGenerator,
        digester: SecretDigester,
        email: VerificationEmail,
        policy: OtpChallengePolicy,
        codes: OtpCodeConfigurationPolicy,
    ): OtpChallengeIssuer = OtpChallengeIssuer(challenges, generator, digester, email, policy, codes)

    @Bean fun otpChallengeVerifier(
        accounts: AccountRepository,
        challenges: OtpChallengeRepository,
        digester: SecretDigester,
        policy: OtpChallengePolicy,
        adminNetwork: AdminNetworkPolicy,
    ): OtpChallengeVerifier = OtpChallengeVerifier(accounts, challenges, digester, policy, adminNetwork)

    @Bean fun refreshIdentityService(
        transaction: AuthenticationTransaction,
        accounts: AccountRepository,
        sessions: RefreshSessionRepository,
        issuer: SessionIssuer,
        digester: SecretDigester,
        clock: Clock,
        adminNetwork: AdminNetworkPolicy,
    ): RefreshIdentityUseCase = RefreshIdentityService(transaction, accounts, sessions, issuer, digester, clock, adminNetwork)

    @Bean fun resolveConsoleAccountsService(
        transaction: AuthenticationTransaction,
        credentials: CredentialAuthenticator,
        contexts: AccountRoleContexts,
    ): ResolveConsoleAccountsUseCase = ResolveConsoleAccountsService(transaction, credentials, contexts)

    @Bean fun requestOtpService(
        transaction: AuthenticationTransaction,
        credentials: CredentialAuthenticator,
        challenges: OtpChallengeIssuer,
        clock: Clock,
    ): RequestOtpUseCase = RequestOtpService(transaction, credentials, challenges, clock)

    @Bean fun resetPasswordService(
        transaction: AuthenticationTransaction,
        verifier: OtpChallengeVerifier,
        rotation: CredentialRotation,
        passwords: PasswordHasher,
        policy: CredentialPolicy,
        clock: Clock,
    ): ResetPasswordUseCase = ResetPasswordService(transaction, verifier, rotation, passwords, policy, clock)

    @Bean fun sessionIssuer(
        sessions: RefreshSessionRepository,
        generator: SecretGenerator,
        digester: SecretDigester,
        tokens: IdentityTokens,
        policy: SessionPolicy,
    ): SessionIssuer = SessionIssuer(sessions, generator, digester, tokens, policy)

    @Bean fun signOutService(
        transaction: AuthenticationTransaction,
        accounts: AccountRepository,
        sessions: RefreshSessionRepository,
        tokens: IdentityTokens,
        clock: Clock,
    ): SignOutUseCase = SignOutService(transaction, accounts, sessions, tokens, clock)

    @Bean fun verifyOtpService(
        transaction: AuthenticationTransaction,
        challenges: OtpChallengeVerifier,
        sessions: SignInFlow,
        clock: Clock,
    ): VerifyOtpUseCase = VerifyOtpService(transaction, challenges, sessions, clock)

    @Bean fun signInFlow(sessions: SessionIssuer) = SignInFlow(sessions)

    @Bean fun createStaffCredentialUseCase(
        work: IdentityUnitOfWork,
        profiles: StaffIdentityProfiles,
        provisioning: LoginIdentityProvisioning,
        identities: LoginIdentityRepository,
        policy: CredentialPolicy,
    ): CreateStaffCredentialUseCase = CreateStaffCredentialService(work, profiles, provisioning, identities, policy)

    @Bean fun revokeStaffSessionsUseCase(
        work: IdentityUnitOfWork,
        sessions: RefreshSessionRepository,
    ): RevokeStaffSessionsUseCase = RevokeStaffSessionsService(work, sessions)

    @Bean fun currentIdentity(): CurrentIdentity =
        com.diid.stayflow.authentication.adapter.outbound.security
            .SecurityContextCurrentIdentity()

    @Bean fun readCurrentIdentityUseCase(current: CurrentIdentity): ReadCurrentIdentityUseCase = ReadCurrentIdentityService(current)

    @Bean fun readSignInTimeUseCase(
        transaction: AuthenticationTransaction,
        sessions: RefreshSessionRepository,
    ): ReadSignInTimeUseCase = ReadSignInTimeService(transaction, sessions)

    @Bean fun readActorContextUseCase(
        @org.springframework.beans.factory.annotation.Qualifier("identityAccounts") accounts: AccountRepository,
        transaction: AuthenticationTransaction,
    ): ReadActorContextUseCase = ReadActorContextService(accounts, transaction)

    @Bean fun requestActionVerificationUseCase(
        transaction: AuthenticationTransaction,
        accounts: AccountRepository,
        issuer: OtpChallengeIssuer,
        email: VerificationEmail,
        policy: OtpChallengePolicy,
        clock: Clock,
    ): RequestActionVerificationUseCase = RequestActionVerificationService(transaction, accounts, issuer, email, policy, clock)

    @Bean fun consumeActionVerificationUseCase(
        work: IdentityUnitOfWork,
        accounts: AccountRepository,
        challenges: OtpChallengeRepository,
        digester: SecretDigester,
        policy: OtpChallengePolicy,
        clock: Clock,
    ): ConsumeActionVerificationUseCase = ConsumeActionVerificationService(work, accounts, challenges, digester, policy, clock)

    @Bean fun revokePermissionsVerificationSession(
        current: CurrentIdentity,
        accounts: AccountRepository,
        sessions: RefreshSessionRepository,
        clock: Clock,
    ) = RevokePermissionsVerificationSession(current, accounts, sessions, clock)

    @Bean fun requestRevokePermissionsVerification(
        work: IdentityUnitOfWork,
        session: RevokePermissionsVerificationSession,
        request: RequestActionVerificationUseCase,
    ): RequestRevokePermissionsVerificationUseCase = RequestRevokePermissionsVerificationService(work, session, request)

    @Bean fun verifyRevokePermissions(
        work: IdentityUnitOfWork,
        session: RevokePermissionsVerificationSession,
        sessions: RefreshSessionRepository,
        consume: ConsumeActionVerificationUseCase,
        clock: Clock,
    ): VerifyRevokePermissionsUseCase = VerifyRevokePermissionsService(work, session, sessions, consume, clock)

    @Bean fun roomActivationVerificationSession(
        current: CurrentIdentity,
        accounts: AccountRepository,
        sessions: RefreshSessionRepository,
        clock: Clock,
    ) = RoomActivationVerificationSession(current, accounts, sessions, clock)

    @Bean fun requestRoomActivationVerification(
        work: IdentityUnitOfWork,
        session: RoomActivationVerificationSession,
        request: RequestActionVerificationUseCase,
    ): RequestRoomActivationVerificationUseCase = RequestRoomActivationVerificationService(work, session, request)

    @Bean fun verifyRoomActivation(
        work: IdentityUnitOfWork,
        session: RoomActivationVerificationSession,
        sessions: RefreshSessionRepository,
        consume: ConsumeActionVerificationUseCase,
        clock: Clock,
    ): VerifyRoomActivationUseCase = VerifyRoomActivationService(work, session, sessions, consume, clock)
}
