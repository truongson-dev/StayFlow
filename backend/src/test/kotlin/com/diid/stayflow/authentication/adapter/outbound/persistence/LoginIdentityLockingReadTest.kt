package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authentication.application.service.AuthenticationTransaction
import com.diid.stayflow.authentication.application.service.ReadActorContextService
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.LoginIdentityLock
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountProfiles
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import jakarta.persistence.EntityManager
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.mock
import org.mockito.Mockito.spy
import org.mockito.Mockito.verifyNoInteractions
import java.time.Instant

/** Guard the nullable identity/actor contracts used by every cross-context adapter, not just Agency. */
class LoginIdentityLockingReadTest {
    @ParameterizedTest
    @EnumSource(value = SubjectType::class, names = ["OWNER", "STAFF", "AGENCY"])
    fun `moved subject has no verified identity and never follows the new link`(type: SubjectType) {
        val em = mock(EntityManager::class.java)
        val identities = spy(JpaLoginIdentityRepository(em))
        val subject = Subject(type, "account", if (type == SubjectType.STAFF) "hotel" else null)
        doReturn(LoginIdentityLock.STATE_CHANGED).`when`(identities).lockAccounts(listOf(subject), emptyList())
        val profiles = mock(AccountProfiles::class.java)
        val admins = mock(AccountRepository::class.java)
        val accounts = IdentityAccountRepository(identities, profiles, profiles, profiles, admins)
        val reader =
            ReadActorContextService(
                accounts,
                AuthenticationTransaction(
                    object : IdentityUnitOfWork {
                        override fun <T> execute(block: () -> T): T = block()
                    },
                ),
            )

        assertNull(identities.findBySubject(subject, lock = true))
        assertNull(accounts.find(subject, lock = true))
        assertNull(reader.execute(ReadActorContextQuery(type.name, subject.id, subject.accommodationId, lock = true)))
        assertThrows(IdentityAuthenticationException::class.java) {
            accounts.updatePassword(subject, "unused-hash", Instant.EPOCH)
        }
        verifyNoInteractions(em, profiles, admins)
    }
}
