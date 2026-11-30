package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.application.command.ActivateSubscriptionRequestCommand
import com.diid.stayflow.subscription.application.command.ReviewSubscriptionRequestCommand
import com.diid.stayflow.subscription.application.command.SelectSubscriptionCommand
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionActor
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAdminContact
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderAudience
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderContact
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderDirectory
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestNotice
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestNotifications
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestRecipient
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.service.SubscriptionComposer
import com.diid.stayflow.subscription.application.service.SubscriptionRequestAnnouncer
import com.diid.stayflow.subscription.application.service.SubscriptionRequestsService
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionOperation
import com.diid.stayflow.subscription.domain.model.SubscriptionReminderProperty
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestStatus
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.ZoneOffset

/**
 * Owner decision 2026-10-29 (Q38, final): the request records whether the purchase replaces the Owner's plan, and
 * Admin's activation applies it to the Owner's one subscription from that moment.
 */
class SubscriptionRequestsServiceTest {
    private val now = PurchaseFixture.now
    private val owner = SubscriptionActor("OWNER", "owner")
    private val admin = SubscriptionActor("ADMIN", "admin")
    private val work =
        object : SubscriptionUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }

    private val agency = SubscriptionActor("AGENCY", "agency-member")
    private val inbox = mutableListOf<Pair<String, Set<String>>>()
    private val adminInbox = mutableListOf<Pair<String, Set<String>>>()
    private var forwardedAgencyName: String? = null
    private var agencyName: String? = "Agency"
    private val sent = mutableListOf<Pair<SubscriptionRequestRecipient, SubscriptionRequestNotice>>()
    private val directory =
        object : SubscriptionReminderDirectory {
            override fun properties(accommodationIds: Set<String>) = emptyList<SubscriptionReminderProperty>()

            override fun owner(ownerId: String) =
                SubscriptionReminderContact(ownerId, "An", "owner@x.test", SubscriptionReminderAudience.OWNER)

            override fun agencies(agencyIds: Set<String>) =
                agencyIds.map { SubscriptionReminderContact(it, agencyName, "agency@x.test", SubscriptionReminderAudience.AGENCY) }

            override fun admins() =
                listOf(
                    SubscriptionAdminContact("a1", "Admin 1", "admin1@x.test"),
                    SubscriptionAdminContact("a2", "Admin 2", "admin2@x.test"),
                    SubscriptionAdminContact("a3", "Admin without email", ""),
                )

            override fun names(accommodationIds: Set<String>) = accommodationIds.sorted().map { "Hotel $it" }
        }

    private fun service(
        actor: SubscriptionActor,
        repository: PurchaseFixture.Repository,
        access: PurchaseFixture.Access = PurchaseFixture.Access(actor),
        owned: PurchaseFixture.Owned = PurchaseFixture.Owned(),
    ): SubscriptionRequestsService =
        SubscriptionRequestsService(
            work,
            access,
            repository,
            SubscriptionComposer(access, repository, owned),
            SubscriptionRequestAnnouncer(
                repository,
                directory,
                { to, notice -> sent += to to notice },
                object : SubscriptionRequestNotifications {
                    override fun submitted(
                        requestId: String,
                        agencyId: String,
                        accommodationIds: Set<String>,
                        notice: SubscriptionRequestNotice,
                    ) {
                        inbox += requestId to accommodationIds
                    }

                    override fun forwarded(
                        requestId: String,
                        adminIds: Set<String>,
                        agencyName: String,
                        notice: SubscriptionRequestNotice,
                    ) {
                        adminInbox += requestId to adminIds
                        forwardedAgencyName = agencyName
                    }
                },
            ),
            Clock.fixed(now, ZoneOffset.UTC),
        )

    private fun heard() = sent.map { (to, notice) -> "${notice.event} ${to.party} ${to.email}" }

    private fun submit(
        existing: OwnerSubscription,
        repository: PurchaseFixture.Repository,
        plan: String,
        months: Int,
    ): String {
        val quote =
            SubscriptionComposer(PurchaseFixture.Access(owner), repository, PurchaseFixture.Owned())
                .compose(owner, SelectSubscriptionCommand(existing.id, existing.revision, plan, emptyList(), listOf("first"), months), now)
                .quote
        val command =
            SelectSubscriptionCommand(existing.id, existing.revision, plan, emptyList(), listOf("first"), months, quote.token)
        return service(owner, repository).submit(command).id
    }

    private fun forward(
        repository: PurchaseFixture.Repository,
        id: String,
    ) {
        val request = repository.requests.getValue(id)
        repository.requests[id] = request.forward("agency-member", null, now, "forwarded")
    }

    @Test fun `a request for another plan records that it replaces the current one and a same-plan request records a renewal`() {
        val trial = PurchaseFixture.trial()
        val change = PurchaseFixture.Repository(trial)
        val changeId = submit(trial, change, "PRO", 3)
        assertEquals(SubscriptionOperation.CHANGE, change.requests.getValue(changeId).operation)
        assertEquals(3, change.requests.getValue(changeId).months)

        val running = PurchaseFixture.paid("PRO", 3)
        val renewal = PurchaseFixture.Repository(running)
        val renewalId = submit(running, renewal, "PRO", 3)
        assertEquals(SubscriptionOperation.RENEW, renewal.requests.getValue(renewalId).operation)
    }

    @Test fun `activating a purchase during the trial ends the trial at once and starts the paid plan then`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        forward(repository, id)

        service(admin, repository).activate(ActivateSubscriptionRequestCommand(id, "forwarded", 500))

        val (saved, expectedRevision) = repository.saved.single()
        assertEquals(trial.revision, expectedRevision)
        assertEquals(trial.id, saved.id, "the trial row becomes the paid plan: still one subscription")
        assertEquals("PRO", saved.planCode)
        assertEquals(now, saved.startsAt, "the trial's remaining days are dropped")
        assertEquals(OwnerSubscription.expiry(now, 3), saved.expiresAt)
        assertEquals(500, saved.agreedAmount)
        assertEquals(SubscriptionRequestStatus.ACTIVATED, repository.requests.getValue(id).status)
    }

    @Test fun `activating a same-plan renewal accumulates behind the current period`() {
        val running = PurchaseFixture.paid("PRO", 3)
        val repository = PurchaseFixture.Repository(running)
        val id = submit(running, repository, "PRO", 3)
        forward(repository, id)

        service(admin, repository).activate(ActivateSubscriptionRequestCommand(id, "forwarded", 540))

        val saved = repository.saved.single().first
        assertEquals(running.expiresAt, saved.startsAt)
        assertEquals(OwnerSubscription.expiry(running.expiresAt, 3), saved.expiresAt)
    }

    @Test fun `a subscription changed after the request was made cannot be activated over`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        forward(repository, id)
        repository.existing = trial.copy(revision = "changed-meanwhile")

        val failure =
            assertThrows(SubscriptionFailure::class.java) {
                service(admin, repository).activate(ActivateSubscriptionRequestCommand(id, "forwarded", 500))
            }

        assertEquals("SUBSCRIPTION_CHANGED", failure.code)
        assertEquals(0, repository.saved.size)
    }

    @Test fun `automatic coverage does not invalidate a paid renewal and the newly covered hotel stays covered`() {
        val running = PurchaseFixture.paid("PRO", 3)
        val repository = PurchaseFixture.Repository(running)
        val id = submit(running, repository, "PRO", 3)
        forward(repository, id)
        repository.existing = running.admitting("second", PurchaseFixture.catalog.single { it.code == "PRO" }, now, "auto-revision")
        repository.automaticCoverageRevision = running.revision

        service(admin, repository).activate(ActivateSubscriptionRequestCommand(id, "forwarded", 540))

        val (saved, revision) = repository.saved.single()
        assertEquals("auto-revision", revision)
        assertEquals(setOf("first", "second"), saved.accommodationIds)
        assertEquals(running.expiresAt, saved.startsAt)
    }

    @Test fun `activation rechecks property ownership and managing Agency before saving`() {
        for ((access, expected) in listOf(
            PurchaseFixture.Access(admin, ownerId = "new-owner") to "SUBSCRIPTION_CHANGED",
            PurchaseFixture.Access(admin, agencyId = "new-agency") to "SUBSCRIPTION_AGENCY_MISMATCH",
        )) {
            val trial = PurchaseFixture.trial()
            val repository = PurchaseFixture.Repository(trial)
            val id = submit(trial, repository, "PRO", 3)
            forward(repository, id)
            val failure =
                assertThrows(SubscriptionFailure::class.java) {
                    service(admin, repository, access).activate(ActivateSubscriptionRequestCommand(id, "forwarded", 500))
                }
            assertEquals(expected, failure.code)
            assertEquals(0, repository.saved.size)
            assertEquals(SubscriptionRequestStatus.FORWARDED_TO_ADMIN, repository.requests.getValue(id).status)
        }
    }

    @Test fun `automatic coverage is still assessed against the current requested plan limit`() {
        val running = PurchaseFixture.paid("PRO", 3)
        val repository = PurchaseFixture.Repository(running)
        val id = submit(running, repository, "PRO", 3)
        forward(repository, id)
        repository.existing = running.copy(accommodationIds = setOf("first", "second", "third", "fourth"), revision = "automatic")
        repository.automaticCoverageRevision = running.revision
        val failure =
            assertThrows(SubscriptionFailure::class.java) {
                service(admin, repository).activate(ActivateSubscriptionRequestCommand(id, "forwarded", 540))
            }
        assertEquals("SUBSCRIPTION_CAPACITY_EXCEEDED", failure.code)
        assertEquals(0, repository.saved.size)
    }

    @Test fun `a request left pending by the full-coverage rule fails at activation with the readable error`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        forward(repository, id)

        val failure =
            assertThrows(SubscriptionFailure::class.java) {
                service(
                    admin,
                    repository,
                    owned = PurchaseFixture.Owned(2),
                ).activate(ActivateSubscriptionRequestCommand(id, "forwarded", 500))
            }

        assertEquals("SUBSCRIPTION_COVERAGE_INCOMPLETE", failure.code)
        assertEquals(mapOf("resource" to "coverage", "used" to 1L, "limit" to 2), failure.params)
        assertEquals(0, repository.saved.size)
        assertEquals(SubscriptionRequestStatus.FORWARDED_TO_ADMIN, repository.requests.getValue(id).status)
    }

    @Test fun `a submitted request tells only the managing Agency, naming the plan, term and hotels`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        assertEquals(listOf(id to setOf("first")), inbox)
        assertEquals(emptyList<Pair<String, Set<String>>>(), adminInbox)
        assertEquals(listOf("SUBMITTED AGENCY agency@x.test"), heard())
        val notice = sent.single().second
        assertEquals(3, notice.months)
        assertEquals(listOf("Hotel first"), notice.propertyNames)
        assertEquals(PurchaseFixture.catalog.single { it.code == "PRO" }.name, notice.planName)
    }

    @Test fun `forwarding tells every active Admin and not the Owner`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        sent.clear()
        service(agency, repository).forward(ReviewSubscriptionRequestCommand(id, repository.requests.getValue(id).revision, "paid"))
        assertEquals(listOf("FORWARDED ADMIN admin1@x.test", "FORWARDED ADMIN admin2@x.test"), heard())
        assertEquals(listOf(id to setOf("a1", "a2", "a3")), adminInbox)
        assertEquals("Agency", forwardedAgencyName)
        sent.forEach { (_, notice) ->
            assertEquals(listOf("Hotel first"), notice.propertyNames)
            assertEquals(PurchaseFixture.catalog.single { it.code == "PRO" }.name, notice.planName)
            assertEquals(3, notice.months)
        }
    }

    @Test fun `forwarding identifies the Agency even without its contact name`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        agencyName = null
        sent.clear()
        service(agency, repository).forward(ReviewSubscriptionRequestCommand(id, repository.requests.getValue(id).revision, null))
        assertEquals(repository.requests.getValue(id).agencyId, forwardedAgencyName)
    }

    @Test fun `repeating a forward cannot create another Admin notice or email`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        val command = ReviewSubscriptionRequestCommand(id, repository.requests.getValue(id).revision, "paid")
        service(agency, repository).forward(command)
        sent.clear()
        adminInbox.clear()
        assertThrows(SubscriptionFailure::class.java) { service(agency, repository).forward(command) }
        assertThrows(SubscriptionFailure::class.java) {
            service(agency, repository).forward(command.copy(expectedRevision = repository.requests.getValue(id).revision))
        }
        assertEquals(emptyList<String>(), heard())
        assertEquals(emptyList<Pair<String, Set<String>>>(), adminInbox)
    }

    @Test fun `an Agency rejection tells only the Owner and an Admin rejection tells the Owner and the Agency, both with the reason`() {
        val trial = PurchaseFixture.trial()
        val byAgency = PurchaseFixture.Repository(trial)
        val first = submit(trial, byAgency, "PRO", 3)
        sent.clear()
        service(agency, byAgency).reject(ReviewSubscriptionRequestCommand(first, byAgency.requests.getValue(first).revision, "No payment"))
        assertEquals(listOf("REJECTED OWNER owner@x.test"), heard())
        assertEquals("No payment", sent.single().second.reason)

        val byAdmin = PurchaseFixture.Repository(trial)
        val second = submit(trial, byAdmin, "PRO", 3)
        forward(byAdmin, second)
        sent.clear()
        service(admin, byAdmin).reject(ReviewSubscriptionRequestCommand(second, byAdmin.requests.getValue(second).revision, "Wrong amount"))
        assertEquals(listOf("REJECTED OWNER owner@x.test", "REJECTED AGENCY agency@x.test"), heard())
        assertEquals(setOf("Wrong amount"), sent.map { it.second.reason }.toSet())
    }

    @Test fun `activation tells the Owner and the Agency and not the Admin who activated`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        forward(repository, id)
        sent.clear()
        service(admin, repository).activate(ActivateSubscriptionRequestCommand(id, "forwarded", 500))
        assertEquals(listOf("ACTIVATED OWNER owner@x.test", "ACTIVATED AGENCY agency@x.test"), heard())
    }

    @Test fun `cancelling tells only the Agency`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        sent.clear()
        service(owner, repository).cancel(ReviewSubscriptionRequestCommand(id, repository.requests.getValue(id).revision, null))
        assertEquals(listOf("CANCELLED AGENCY agency@x.test"), heard())
    }

    @Test fun `a step that fails tells nobody`() {
        val trial = PurchaseFixture.trial()
        val repository = PurchaseFixture.Repository(trial)
        val id = submit(trial, repository, "PRO", 3)
        sent.clear()
        assertThrows(SubscriptionFailure::class.java) {
            service(owner, repository).cancel(ReviewSubscriptionRequestCommand(id, "stale", null))
        }
        assertThrows(SubscriptionFailure::class.java) {
            service(agency, repository).forward(ReviewSubscriptionRequestCommand(id, "stale", null))
        }
        assertEquals(emptyList<String>(), heard())
        assertEquals(emptyList<Pair<String, Set<String>>>(), adminInbox)
    }
}
