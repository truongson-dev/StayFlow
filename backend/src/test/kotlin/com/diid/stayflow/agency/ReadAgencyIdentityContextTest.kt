package com.diid.stayflow.agency

import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.query.ReadAgencyIdentityContextQuery
import com.diid.stayflow.agency.application.service.ReadAgencyIdentityContextService
import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.model.AgencyAccount
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class ReadAgencyIdentityContextTest {
    private val now = Instant.parse("2026-09-13T00:00:00Z")
    private val original = AgencyAccount.register("agency-1", "agency@example.test", "Agency", null, now)
    private var current = original
    private var locked = false
    private val accounts =
        object : AgencyAccountRepository {
            override fun create(account: AgencyAccount) = save(account)

            override fun find(
                id: String,
                lock: Boolean,
            ): AgencyAccount? {
                locked = lock
                return current.takeIf { it.id == id }
            }

            override fun findByEmail(email: String) = original.takeIf { it.email == email }

            override fun save(account: AgencyAccount): AgencyAccount {
                current = account
                return account
            }
        }
    private val work =
        object : AgencyUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val reader = ReadAgencyIdentityContextService(accounts, work)

    @Test fun `locked email lookup returns latest account state`() {
        current = original.changeStatus(false, now.plusSeconds(1))
        val result = reader.execute(ReadAgencyIdentityContextQuery(email = " AGENCY@example.test ", lock = true))!!
        assertTrue(locked)
        assertFalse(result.active)
        assertEquals(original.id, result.id)
    }

    @Test fun `unknown identity is absent and ambiguous selectors are rejected`() {
        assertNull(reader.execute(ReadAgencyIdentityContextQuery(id = "missing")))
        assertThrows(AgencyFailure::class.java) { reader.execute(ReadAgencyIdentityContextQuery()) }
        assertThrows(AgencyFailure::class.java) {
            reader.execute(ReadAgencyIdentityContextQuery(id = original.id, email = original.email))
        }
    }
}
