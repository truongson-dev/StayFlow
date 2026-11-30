package com.diid.stayflow.authentication.application

import com.diid.stayflow.authentication.application.command.LockLoginIdentitiesCommand
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult
import com.diid.stayflow.authentication.application.service.LockLoginIdentitiesService
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.LoginIdentityLock
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock

class LockLoginIdentitiesTest {
    private val identities = mock(LoginIdentityRepository::class.java)
    private val subjects = listOf(Subject(SubjectType.AGENCY, "member", null))
    private val emails = listOf("new@example.test")
    private val command = LockLoginIdentitiesCommand(listOf(ReadActorContextQuery("AGENCY", "member", null)), emails)
    private val service =
        LockLoginIdentitiesService(
            identities,
            CredentialPolicy(),
            object : IdentityUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            },
        )

    @Test fun `stable locks return the successful application outcome`() {
        doReturn(LoginIdentityLock.LOCKED).`when`(identities).lockAccounts(subjects, emails)
        assertEquals(LockLoginIdentitiesResult.LOCKED, service.execute(command))
    }

    @Test fun `stale identity has an explicit application outcome`() {
        doReturn(LoginIdentityLock.STATE_CHANGED).`when`(identities).lockAccounts(subjects, emails)
        assertEquals(LockLoginIdentitiesResult.STATE_CHANGED, service.execute(command))
    }

    @Test fun `unrelated authentication rejection is not mislabeled as stale state`() {
        val failure = IdentityAuthenticationException()
        doThrow(failure).`when`(identities).lockAccounts(subjects, emails)
        assertSame(failure, assertThrows(IdentityAuthenticationException::class.java) { service.execute(command) })
    }

    @Test fun `technical errors are not mislabeled as stale state`() {
        val failure = IllegalStateException("Database unavailable")
        doThrow(failure).`when`(identities).lockAccounts(subjects, emails)
        assertSame(failure, assertThrows(IllegalStateException::class.java) { service.execute(command) })
    }
}
