package com.diid.stayflow.authentication.infrastructure.config

import com.diid.stayflow.authentication.adapter.outbound.persistence.JdbcGuestDeviceSessionRepository
import com.diid.stayflow.authentication.adapter.outbound.persistence.JpaAdminAccountDirectory
import com.diid.stayflow.authentication.adapter.outbound.persistence.JpaAdminAccountRepository
import com.diid.stayflow.authentication.adapter.outbound.persistence.JpaLoginIdentityRepository
import com.diid.stayflow.authentication.adapter.outbound.persistence.JpaOtpChallengeRepository
import com.diid.stayflow.authentication.adapter.outbound.persistence.JpaOwnerAccountProfiles
import com.diid.stayflow.authentication.adapter.outbound.persistence.JpaOwnerContactDirectory
import com.diid.stayflow.authentication.adapter.outbound.persistence.JpaOwnerRegistrationRepository
import com.diid.stayflow.authentication.adapter.outbound.persistence.JpaRefreshSessionRepository
import com.diid.stayflow.authentication.adapter.outbound.persistence.SpringDataOtpChallengeRepository
import com.diid.stayflow.authentication.adapter.outbound.persistence.SpringDataOwnerAccountRepository
import com.diid.stayflow.authentication.adapter.outbound.persistence.SpringDataRefreshSessionRepository
import com.diid.stayflow.authentication.adapter.outbound.persistence.mapper.AccountPersistenceMapper
import com.diid.stayflow.authentication.adapter.outbound.persistence.mapper.OtpChallengePersistenceMapper
import com.diid.stayflow.authentication.adapter.outbound.persistence.mapper.RefreshSessionPersistenceMapper
import com.diid.stayflow.authentication.domain.port.outbound.AccountProfiles
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.AdminAccountDirectory
import com.diid.stayflow.authentication.domain.port.outbound.GuestDeviceSessionRepository
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.port.outbound.OwnerContactDirectory
import com.diid.stayflow.authentication.domain.port.outbound.OwnerRegistrationRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

/** Connects each repository to its adapter and mapper, keeping JPA and Spring Data outside domain/application. */
@Configuration(proxyBeanMethods = false)
class IdentityPersistenceConfiguration {
    @Bean fun ownerAccountStatusRepository(
        owners: SpringDataOwnerAccountRepository,
    ): com.diid.stayflow.authentication.domain.port.outbound.OwnerAccountStatusRepository =
        com.diid.stayflow.authentication.adapter.outbound.persistence
            .JpaOwnerAccountStatusRepository(owners)

    @Bean fun guestDeviceSessionRepository(jdbc: JdbcTemplate): GuestDeviceSessionRepository = JdbcGuestDeviceSessionRepository(jdbc)

    @Bean fun ownerRegistrationRepository(em: EntityManager): OwnerRegistrationRepository = JpaOwnerRegistrationRepository(em)

    @Bean fun accountPersistenceMapper() = AccountPersistenceMapper()

    @Bean fun otpChallengePersistenceMapper() = OtpChallengePersistenceMapper()

    @Bean fun refreshSessionPersistenceMapper() = RefreshSessionPersistenceMapper()

    @Bean fun loginIdentityRepository(entityManager: EntityManager): LoginIdentityRepository = JpaLoginIdentityRepository(entityManager)

    @Bean("ownerAccountProfiles")
    fun ownerAccountProfiles(
        owners: SpringDataOwnerAccountRepository,
        mapper: AccountPersistenceMapper,
        entityManager: EntityManager,
    ): AccountProfiles = JpaOwnerAccountProfiles(owners, mapper, entityManager)

    @Bean("adminIdentityAccounts")
    fun adminIdentityAccounts(entityManager: EntityManager): AccountRepository = JpaAdminAccountRepository(entityManager)

    @Bean fun adminAccountDirectory(entityManager: EntityManager): AdminAccountDirectory = JpaAdminAccountDirectory(entityManager)

    @Bean fun ownerContactDirectory(entityManager: EntityManager): OwnerContactDirectory = JpaOwnerContactDirectory(entityManager)

    @Bean fun otpChallengeRepository(
        repository: SpringDataOtpChallengeRepository,
        mapper: OtpChallengePersistenceMapper,
        entityManager: EntityManager,
    ): OtpChallengeRepository = JpaOtpChallengeRepository(repository, mapper, entityManager)

    @Bean fun refreshSessionRepository(
        repository: SpringDataRefreshSessionRepository,
        mapper: RefreshSessionPersistenceMapper,
        entityManager: EntityManager,
    ): RefreshSessionRepository = JpaRefreshSessionRepository(repository, mapper, entityManager)
}
