package com.diid.stayflow.subscription

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.result.AccommodationContextResult
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailLayout
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.shared.infrastructure.mail.MailSettings
import com.diid.stayflow.shared.infrastructure.mail.SmtpMailTransport
import com.diid.stayflow.shared.testing.CapturingMailSender
import com.diid.stayflow.subscription.adapter.outbound.crosscontext.DirectorySubscriptionReminderAdapter
import com.diid.stayflow.subscription.adapter.outbound.email.EmailSubscriptionReminderMail
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAdminContact
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderAudience
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderContact
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderDirectory
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderFailures
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderMail
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderNotices
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.service.RemindExpiringSubscriptionsService
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionExpiryReminder
import com.diid.stayflow.subscription.domain.model.SubscriptionReminderProperty
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.net.URI
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

class SubscriptionExpiryReminderTest {
    private val noFailures =
        object : SubscriptionReminderFailures {
            override fun expiry(failure: RuntimeException) = Unit

            override fun lockNotice(failure: RuntimeException) = Unit
        }
    private val start = Instant.parse("2026-10-01T03:00:00Z")
    private val subscription =
        OwnerSubscription(
            "sub",
            "owner",
            "PRO",
            "rev",
            setOf("hotel-a", "hotel-b", "hotel-c"),
            null,
            null,
            null,
            "admin",
            start,
            months = 3,
        )
    private val vietnam = ZoneId.of("Asia/Ho_Chi_Minh")
    private val hotelA = SubscriptionReminderProperty("hotel-a", "Sông Hàn", vietnam, "agency-1")
    private val hotelB = SubscriptionReminderProperty("hotel-b", "Biển Xanh", vietnam, "agency-1")
    private val hotelC = SubscriptionReminderProperty("hotel-c", "Phố Cổ", vietnam, "agency-2")

    @Test fun `term is calendar months from the start and the reminder window is the last day before the lock`() {
        assertEquals(Instant.parse("2027-01-01T03:00:00Z"), subscription.expiresAt)
        val lock = subscription.expiresAt
        val settings =
            MailSettings(
                "noreply@example.test",
                URI("https://console.example.test/console/"),
                URI("https://admin.example.test/console/"),
                URI("https://room.example.test/logo.png"),
                URI("https://room.example.test/"),
            )
        assertFalse(subscription.reminderDue(lock.minus(Duration.ofDays(1)).minusMillis(1)))
        assertTrue(subscription.reminderDue(lock.minus(Duration.ofDays(1))))
        assertTrue(subscription.reminderDue(lock.minusMillis(1)))
        assertFalse(subscription.expired(lock.minusMillis(1)))
        assertTrue(subscription.expired(lock))
        assertFalse(subscription.reminderDue(lock))
        assertEquals("10:00 01/01/2027", hotelA.localExpiry(lock))
    }

    @Test fun `an early renewal continues from the current expiry and one after the lock starts now`() {
        val beforeLock = subscription.expiresAt.minus(Duration.ofDays(10))
        assertEquals(subscription.expiresAt, OwnerSubscription.periodStart(subscription, beforeLock))
        assertEquals(
            Instant.parse("2027-02-01T03:00:00Z"),
            OwnerSubscription.expiry(OwnerSubscription.periodStart(subscription, beforeLock), 1),
        )
        val afterLock = subscription.expiresAt.plus(Duration.ofDays(3))
        assertEquals(afterLock, OwnerSubscription.periodStart(subscription, afterLock))
        assertEquals(subscription.expiresAt, OwnerSubscription.periodStart(subscription, subscription.expiresAt))
        assertEquals(beforeLock, OwnerSubscription.periodStart(null, beforeLock))
    }

    @Test fun `recipients are the Owner and each managing Agency with only the hotels it manages`() {
        val recipients = SubscriptionExpiryReminder.recipients(subscription, listOf(hotelA, hotelB, hotelC))
        assertEquals("owner", recipients.ownerId)
        assertEquals(mapOf("agency-1" to listOf(hotelA, hotelB), "agency-2" to listOf(hotelC)), recipients.agencies)
    }

    @Test fun `a claimed period is announced once in-app and by mail and a lost claim announces nothing`() {
        val repository = mock(SubscriptionRepository::class.java)
        val now = subscription.expiresAt.minus(Duration.ofHours(23))
        `when`(repository.expiringSubscriptions(now, now.plus(Duration.ofDays(1)), 50)).thenReturn(listOf(subscription))
        `when`(repository.claimExpiryReminder("sub", subscription.expiresAt)).thenReturn(true, false)
        val notices = mutableListOf<String>()
        val mails = mutableListOf<String>()
        val service =
            RemindExpiringSubscriptionsService(
                object : SubscriptionUnitOfWork {
                    override fun <T> execute(block: () -> T): T = block()
                },
                repository,
                object : SubscriptionReminderDirectory {
                    override fun properties(accommodationIds: Set<String>) = listOf(hotelA, hotelB, hotelC)

                    override fun owner(ownerId: String) =
                        SubscriptionReminderContact(ownerId, "Owner", "owner@example.test", SubscriptionReminderAudience.OWNER)

                    override fun agencies(agencyIds: Set<String>) =
                        agencyIds.map { SubscriptionReminderContact(it, "Agency", "$it@example.test", SubscriptionReminderAudience.AGENCY) }

                    override fun admins() = emptyList<SubscriptionAdminContact>()

                    override fun names(accommodationIds: Set<String>) = emptyList<String>()
                },
                object : SubscriptionReminderNotices {
                    override fun owner(
                        eventId: String,
                        ownerId: String,
                        property: SubscriptionReminderProperty,
                        expiresAt: Instant,
                    ) {
                        notices += "owner:$ownerId:${property.accommodationId}:$eventId"
                    }

                    override fun agency(
                        eventId: String,
                        agencyId: String,
                        property: SubscriptionReminderProperty,
                        expiresAt: Instant,
                    ) {
                        notices += "agency:$agencyId:${property.accommodationId}"
                    }
                },
                object : SubscriptionReminderMail {
                    override fun expiring(
                        to: SubscriptionReminderContact,
                        properties: List<SubscriptionReminderProperty>,
                        expiresAt: Instant,
                    ) {
                        mails += "${to.id}:${properties.map { it.accommodationId }.sorted()}"
                    }

                    override fun locked(
                        to: SubscriptionReminderContact,
                        properties: List<SubscriptionReminderProperty>,
                        expiredAt: Instant,
                    ) {
                        mails += "locked ${to.id}:${properties.map { it.accommodationId }.sorted()}"
                    }
                },
                noFailures,
                Clock.fixed(now, ZoneOffset.UTC),
            )
        assertEquals(1, service.execute())
        val event = "subscription-expiring:sub:${subscription.expiresAt.toEpochMilli()}"
        assertEquals(
            listOf(
                "owner:owner:hotel-b:$event",
                "owner:owner:hotel-c:$event",
                "owner:owner:hotel-a:$event",
                "agency:agency-1:hotel-b",
                "agency:agency-1:hotel-a",
                "agency:agency-2:hotel-c",
            ),
            notices,
        )
        assertEquals(listOf("owner:[hotel-a, hotel-b, hotel-c]", "agency-1:[hotel-a, hotel-b]", "agency-2:[hotel-c]"), mails)
        assertEquals(0, service.execute())
        assertEquals(6, notices.size)
        assertEquals(3, mails.size)
    }

    @Test fun `a hotel without a managing Agency fails the reminder instead of skipping the Agency`() {
        val directory =
            DirectorySubscriptionReminderAdapter(
                object : ReadAccommodationContextUseCase {
                    override fun execute(
                        accommodationId: String,
                        lock: Boolean,
                    ) = AccommodationContextResult(accommodationId, "owner", "Phố Cổ", "active", null, agencyId = null)
                },
                mock(ReadActorContextUseCase::class.java),
                mock(ReadAgencyContactsUseCase::class.java),
                mock(ListActiveAdminContactsUseCase::class.java),
            )
        val failure = assertThrows(IllegalStateException::class.java) { directory.properties(setOf("hotel-c")) }
        assertEquals("Accommodation hotel-c has no managing Agency", failure.message)
    }

    @Test fun `the reminder mail lists each hotel with its local lock time and escapes names`() {
        val transport = CapturingMailSender()
        val lock = subscription.expiresAt
        val settings =
            MailSettings(
                "noreply@example.test",
                URI("https://console.example.test/console/"),
                URI("https://admin.example.test/console/"),
                URI("https://room.example.test/logo.png"),
                URI("https://room.example.test/"),
            )
        val mailer = AfterCommitMailer(SmtpMailTransport(transport, settings.from), { it.run() }, pause = {})
        val mail = EmailSubscriptionReminderMail(mailer, MailNotices(settings, MailLayout(settings.logo.toString())), settings)
        mail.expiring(
            SubscriptionReminderContact("owner", "An <b>", "owner@example.test", SubscriptionReminderAudience.OWNER),
            listOf(hotelA, hotelC),
            lock,
        )
        val message = transport.messages.single()
        assertEquals("Gói StayFlow sắp hết hạn", message.subject)
        assertEquals("owner@example.test", message.allRecipients.single().toString())
        val bodies = CapturingMailSender.bodies(message)
        assertTrue("Sông Hàn: hết hạn lúc 10:00 01/01/2027" in bodies.getValue("text/plain"))
        assertTrue("Vào Chọn gói để gửi yêu cầu gia hạn qua Agency." in bodies.getValue("text/plain"))
        assertTrue("An &lt;b&gt;" in bodies.getValue("text/html"))
        assertFalse("<b>" in bodies.getValue("text/html"))
        assertTrue("Xem gói StayFlow: https://console.example.test/console/owner/subscriptions" in bodies.getValue("text/plain"))
        assertTrue("href=\"https://console.example.test/console/owner/subscriptions\"" in bodies.getValue("text/html"))

        mail.expiring(
            SubscriptionReminderContact("agency-1", "Agency", "agency@example.test", SubscriptionReminderAudience.AGENCY),
            listOf(hotelA),
            lock,
        )
        val agency = CapturingMailSender.bodies(transport.messages.last())
        assertTrue("Theo dõi yêu cầu gia hạn của chủ cơ sở." in agency.getValue("text/plain"))
        assertTrue("Xem gói StayFlow: https://console.example.test/console/provider/subscriptions" in agency.getValue("text/plain"))
    }

    private fun lockService(
        repository: SubscriptionRepository,
        mails: MutableList<String>,
    ) = RemindExpiringSubscriptionsService(
        object : SubscriptionUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        },
        repository,
        object : SubscriptionReminderDirectory {
            override fun properties(accommodationIds: Set<String>) = listOf(hotelA, hotelB, hotelC)

            override fun owner(ownerId: String) =
                SubscriptionReminderContact(ownerId, "Owner", "owner@example.test", SubscriptionReminderAudience.OWNER)

            override fun agencies(agencyIds: Set<String>) =
                agencyIds.map { SubscriptionReminderContact(it, "Agency", "$it@example.test", SubscriptionReminderAudience.AGENCY) }

            override fun admins() = emptyList<SubscriptionAdminContact>()

            override fun names(accommodationIds: Set<String>) = emptyList<String>()
        },
        object : SubscriptionReminderNotices {
            override fun owner(
                eventId: String,
                ownerId: String,
                property: SubscriptionReminderProperty,
                expiresAt: Instant,
            ) = Unit

            override fun agency(
                eventId: String,
                agencyId: String,
                property: SubscriptionReminderProperty,
                expiresAt: Instant,
            ) = Unit
        },
        object : SubscriptionReminderMail {
            override fun expiring(
                to: SubscriptionReminderContact,
                properties: List<SubscriptionReminderProperty>,
                expiresAt: Instant,
            ) {
                mails += "expiring ${to.id}"
            }

            override fun locked(
                to: SubscriptionReminderContact,
                properties: List<SubscriptionReminderProperty>,
                expiredAt: Instant,
            ) {
                mails += "locked ${to.id}:${properties.map { it.accommodationId }.sorted()}"
            }
        },
        noFailures,
        Clock.fixed(subscription.expiresAt.plus(Duration.ofHours(1)), ZoneOffset.UTC),
    )

    @Test fun `a period that ended tells the Owner and each managing Agency once`() {
        val repository = mock(SubscriptionRepository::class.java)
        val now = subscription.expiresAt.plus(Duration.ofHours(1))
        `when`(repository.endedSubscriptions(now, 50)).thenReturn(listOf(subscription))
        `when`(repository.claimLockNotice("sub", subscription.expiresAt)).thenReturn(true, false)
        val mails = mutableListOf<String>()
        val service = lockService(repository, mails)
        assertEquals(1, service.execute())
        assertEquals(
            listOf("locked owner:[hotel-a, hotel-b, hotel-c]", "locked agency-1:[hotel-a, hotel-b]", "locked agency-2:[hotel-c]"),
            mails,
        )
        assertEquals(0, service.execute())
        assertEquals(3, mails.size)
    }

    @Test fun `a subscription renewed before its claim is not announced as locked`() {
        val repository = mock(SubscriptionRepository::class.java)
        val now = subscription.expiresAt.plus(Duration.ofHours(1))
        `when`(repository.endedSubscriptions(now, 50)).thenReturn(listOf(subscription))
        `when`(repository.claimLockNotice("sub", subscription.expiresAt)).thenReturn(false)
        val mails = mutableListOf<String>()
        assertEquals(0, lockService(repository, mails).execute())
        assertEquals(emptyList<String>(), mails)
    }
}
