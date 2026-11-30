package com.diid.stayflow.property.application

import com.diid.stayflow.property.adapter.outbound.email.EmailPropertyMail
import com.diid.stayflow.property.application.command.AccommodationDetails
import com.diid.stayflow.property.application.command.AvailabilityCommand
import com.diid.stayflow.property.application.command.CreateAccommodationCommand
import com.diid.stayflow.property.application.command.CustomerDetails
import com.diid.stayflow.property.application.command.TransferAgencyClientsCommand
import com.diid.stayflow.property.application.command.VerifiedAvailabilityCommand
import com.diid.stayflow.property.application.port.outbound.CreatedCustomer
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyAssignments
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyContacts
import com.diid.stayflow.property.application.port.outbound.PropertyAuthorization
import com.diid.stayflow.property.application.port.outbound.PropertyBusinessDays
import com.diid.stayflow.property.application.port.outbound.PropertyChannels
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.port.outbound.PropertyMailContact
import com.diid.stayflow.property.application.port.outbound.PropertySubscriptionCover
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.AccommodationOwnerResult
import com.diid.stayflow.property.application.service.ChangeAccommodationAvailabilityService
import com.diid.stayflow.property.application.service.CreateAccommodationService
import com.diid.stayflow.property.application.service.PropertyAccess
import com.diid.stayflow.property.application.service.PropertyActionMaterial
import com.diid.stayflow.property.application.service.TransferAgencyClientsService
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import com.diid.stayflow.property.domain.service.PropertyAccessPolicy
import com.diid.stayflow.shared.testing.MailProbe
import com.diid.stayflow.shared.testing.anyValue
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyInt
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/**
 * Who is mailed, and who is not, when a hotel is opened for a new Owner, suspended or resumed, and when hotels move to another
 * Agency. The real Property sender runs on the capturing mailer, so a recipient here is an address that would get a mail.
 */
class PropertyHotelMailTest {
    private val probe = MailProbe()
    private val mail = EmailPropertyMail(probe.mailer, probe.notices)
    private val now = Instant.parse("2026-10-31T03:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val work =
        object : PropertyUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val permissions = mock(PropertyAuthorization::class.java)
    private val repository = mock(AccommodationRepository::class.java)
    private val customers = mock(PropertyCustomerAccounts::class.java)
    private val verification = mock(PropertyActionVerification::class.java)
    private val access = PropertyAccess(permissions, repository, PropertyAccessPolicy())
    private val password = "correct-password-123"

    private var agencyContacts = mutableMapOf<String, PropertyMailContact>()
    private val agencies = PropertyAgencyContacts { agencyContacts[it] }
    private val ownerContact = AccommodationOwnerResult("An", "owner@hotel.test", null, true)

    private fun hotel(
        id: String = "hotel",
        ownerId: String = "owner-1",
        agencyId: String = "agency-1",
    ) = Accommodation.create(id, ownerId, "Sông Hàn $id", id.uppercase(), "hotel", null, null, null, now.minusSeconds(3600), agencyId)

    private fun available(hotel: Accommodation = hotel()) {
        `when`(repository.find(hotel.id, false)).thenReturn(hotel)
        `when`(repository.find(hotel.id, true)).thenReturn(hotel)
        `when`(repository.save(anyValue(Accommodation::class.java))).thenAnswer { it.arguments[0] }
        `when`(customers.contacts(setOf(hotel.ownerId))).thenReturn(mapOf(hotel.ownerId to ownerContact))
        `when`(verification.consume(anyValue(), anyValue(), anyValue(), anyValue())).thenReturn(true)
        agencyContacts["agency-1"] = PropertyMailContact("Đại lý A", "agency@agency.test")
    }

    private fun actorOf(kind: PropertyActorKind) =
        when (kind) {
            PropertyActorKind.AGENCY -> PropertyActor(kind, "agency-1", null)
            PropertyActorKind.OWNER -> PropertyActor(kind, "owner-1", null)
            PropertyActorKind.STAFF -> PropertyActor(kind, "staff-1", "hotel")
            else -> PropertyActor(kind, "admin-1", null)
        }

    private fun availability(
        kind: PropertyActorKind,
        suspended: Boolean,
    ) = ChangeAccommodationAvailabilityService(
        work,
        access,
        repository,
        verification,
        PropertyActionMaterial(),
        customers,
        agencies,
        mail,
        clock,
    ).execute(VerifiedAvailabilityCommand(AvailabilityCommand(actorOf(kind), "hotel", suspended), "challenge", "123456"))

    private fun opening(
        trialEndsAt: Instant?,
        usesExistingLogin: Boolean = false,
    ): CreateAccommodationService {
        val cover = mock(PropertySubscriptionCover::class.java)
        `when`(cover.cover(anyValue(), anyValue())).thenReturn(trialEndsAt)
        `when`(customers.create(anyValue(CustomerDetails::class.java))).thenReturn(CreatedCustomer("owner-new", usesExistingLogin))
        `when`(repository.save(anyValue(Accommodation::class.java))).thenAnswer { it.arguments[0] }
        `when`(repository.list(anyValue<String>(), anyValue<String>(), anyInt(), anyInt())).thenReturn(emptyList())
        agencyContacts["agency-1"] = PropertyMailContact("Đại lý A", "agency@agency.test")
        return CreateAccommodationService(
            work,
            access,
            repository,
            clock,
            customers,
            mock(RoomStatusRepository::class.java),
            PropertyChannels { },
            mock(PropertyAgencyAssignments::class.java),
            PropertyBusinessDays { },
            cover,
            agencies,
            mail,
        )
    }

    private val agency = PropertyActor(PropertyActorKind.AGENCY, "agency-1", null)
    private val details = AccommodationDetails("Sông Hàn", "SH", "hotel", null, null, null, "Asia/Ho_Chi_Minh")
    private val customer = CustomerDetails(" An ", " Owner@Hotel.Test ", null, password)

    @Test
    fun `a hotel opened for a new Owner mails that Owner once with the trial end and no password`() {
        opening(Instant.parse("2026-11-14T17:05:00Z")).execute(CreateAccommodationCommand(agency, details, customer))
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
        assertTrue(probe.texts().single().contains("00:05 ngày 15/11/2026"))
        assertFalse(probe.everything().contains(password))
    }

    @Test
    fun `a new Owner on an email that already has a login is told to use that password and still gets none`() {
        opening(null, usesExistingLogin = true).execute(CreateAccommodationCommand(agency, details, customer))
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
        assertTrue(probe.texts().single().contains("mật khẩu hiện có"))
        assertFalse(probe.everything().contains(password))
    }

    @Test
    fun `a hotel opened for an existing Owner mails nobody`() {
        val service = opening(null)
        `when`(customers.activeOwner("owner-1", true)).thenReturn(true)
        `when`(repository.findManagedOwner("owner-1", "agency-1", true, null)).thenReturn(hotel())
        service.execute(CreateAccommodationCommand(agency, details, ownerId = "owner-1"))
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `a hotel that cannot be opened mails nobody`() {
        val service = opening(null)
        assertThrows(PropertyFailure::class.java) { service.execute(CreateAccommodationCommand(agency, details, customer, "owner-1")) }
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `an Admin suspending a hotel mails the Owner and the managing Agency`() {
        available()
        availability(PropertyActorKind.ADMIN, suspended = true)
        assertEquals(listOf("owner@hotel.test", "agency@agency.test"), probe.recipients())
        assertTrue(probe.subjects().all { it.contains("tạm ngưng") })
    }

    @Test
    fun `an Owner suspending their own hotel mails only the Agency`() {
        available()
        availability(PropertyActorKind.OWNER, suspended = true)
        assertEquals(listOf("agency@agency.test"), probe.recipients())
    }

    @Test
    fun `an Agency member suspending a client's hotel mails only the Owner`() {
        available()
        availability(PropertyActorKind.AGENCY, suspended = true)
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
    }

    @Test
    fun `a staff manager resuming a hotel mails both the Owner and the Agency`() {
        available(hotel().changeAvailability(true, now.minusSeconds(60)))
        availability(PropertyActorKind.STAFF, suspended = false)
        assertEquals(listOf("owner@hotel.test", "agency@agency.test"), probe.recipients())
        assertTrue(probe.subjects().all { it.contains("hoạt động trở lại") })
    }

    @Test
    fun `an Owner resuming their hotel mails only the Agency`() {
        available(hotel().changeAvailability(true, now.minusSeconds(60)))
        availability(PropertyActorKind.OWNER, suspended = false)
        assertEquals(listOf("agency@agency.test"), probe.recipients())
    }

    @Test
    fun `an Agency member resuming a client's hotel mails only the Owner`() {
        available(hotel().changeAvailability(true, now.minusSeconds(60)))
        availability(PropertyActorKind.AGENCY, suspended = false)
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
    }

    @Test
    fun `a hotel whose Agency is inactive or unknown mails only the Owner`() {
        available()
        agencyContacts.clear()
        availability(PropertyActorKind.ADMIN, suspended = true)
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
    }

    @Test
    fun `suspending a hotel already suspended mails nobody`() {
        available(hotel().changeAvailability(true, now.minusSeconds(60)))
        assertThrows(PropertyFailure::class.java) { availability(PropertyActorKind.ADMIN, suspended = true) }
        assertTrue(probe.messages.isEmpty())
    }

    private fun transfer(vararg hotels: Accommodation): Long {
        val all = hotels.toList()
        `when`(repository.listByAgency("agency-1", 0, Int.MAX_VALUE)).thenReturn(all)
        `when`(repository.listByAgency("agency-1", 0, 100)).thenReturn(all, emptyList())
        all.forEach { `when`(repository.find(it.id, true)).thenReturn(it) }
        `when`(repository.save(anyValue(Accommodation::class.java))).thenAnswer { it.arguments[0] }
        `when`(repository.list(anyValue<String>(), anyValue<String>(), anyInt(), anyInt())).thenReturn(emptyList())
        `when`(customers.contacts(all.map { it.ownerId }.toSet())).thenReturn(
            mapOf(
                "owner-1" to ownerContact,
                "owner-2" to AccommodationOwnerResult("Bình", "owner2@hotel.test", null, true),
            ),
        )
        agencyContacts["agency-2"] = PropertyMailContact("Đại lý B", "agency2@agency.test")
        return TransferAgencyClientsService(work, repository, customers, agencies, mail, clock)
            .execute(TransferAgencyClientsCommand("agency-1", "agency-2"))
    }

    @Test
    fun `moving hotels mails each Owner once about their own hotels and the receiving Agency once about all of them`() {
        assertEquals(3, transfer(hotel("h-1"), hotel("h-2"), hotel("h-3", ownerId = "owner-2")))
        assertEquals(listOf("owner@hotel.test", "owner2@hotel.test", "agency2@agency.test"), probe.recipients())
        val owner1 = probe.texts()[0]
        assertTrue(owner1.contains("Sông Hàn h-1") && owner1.contains("Sông Hàn h-2") && !owner1.contains("Sông Hàn h-3"))
        assertTrue(probe.subjects()[2].contains("3 khách sạn"))
    }

    @Test
    fun `moving hotels never mails the Agency they leave`() {
        agencyContacts["agency-1"] = PropertyMailContact("Đại lý A", "agency@agency.test")
        transfer(hotel("h-1"))
        assertFalse(probe.recipients().contains("agency@agency.test"))
    }

    @Test
    fun `moving no hotels mails nobody`() {
        assertEquals(0, transfer())
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `moving hotels to an Agency that is inactive or unknown mails nobody`() {
        `when`(repository.listByAgency("agency-1", 0, Int.MAX_VALUE)).thenReturn(listOf(hotel("h-1")))
        `when`(repository.listByAgency("agency-1", 0, 100)).thenReturn(listOf(hotel("h-1")), emptyList())
        `when`(repository.find("h-1", true)).thenReturn(hotel("h-1"))
        `when`(repository.save(anyValue(Accommodation::class.java))).thenAnswer { it.arguments[0] }
        `when`(repository.list(anyValue<String>(), anyValue<String>(), anyInt(), anyInt())).thenReturn(emptyList())
        `when`(customers.contacts(setOf("owner-1"))).thenReturn(mapOf("owner-1" to ownerContact))
        TransferAgencyClientsService(work, repository, customers, agencies, mail, clock)
            .execute(TransferAgencyClientsCommand("agency-1", "agency-2"))
        assertTrue(probe.messages.isEmpty())
    }

    @Test
    fun `a transfer refused because a hotel changed hands meanwhile mails nobody`() {
        `when`(repository.listByAgency("agency-1", 0, Int.MAX_VALUE)).thenReturn(listOf(hotel("h-1")))
        `when`(repository.listByAgency("agency-1", 0, 100)).thenReturn(listOf(hotel("h-1")), emptyList())
        `when`(repository.find("h-1", true)).thenReturn(hotel("h-1", agencyId = "agency-9"))
        agencyContacts["agency-2"] = PropertyMailContact("Đại lý B", "agency2@agency.test")
        assertThrows(Exception::class.java) {
            TransferAgencyClientsService(work, repository, customers, agencies, mail, clock)
                .execute(TransferAgencyClientsCommand("agency-1", "agency-2"))
        }
        assertTrue(probe.messages.isEmpty())
    }
}
