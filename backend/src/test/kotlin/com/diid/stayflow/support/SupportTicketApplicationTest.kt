package com.diid.stayflow.support

import com.diid.stayflow.support.application.command.ChangeSupportTicketStatusCommand
import com.diid.stayflow.support.application.command.OpenAgencyTicketCommand
import com.diid.stayflow.support.application.command.OpenSupportTicketCommand
import com.diid.stayflow.support.application.command.ReplySupportTicketCommand
import com.diid.stayflow.support.application.command.TransferSupportTicketCommand
import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportAccommodations
import com.diid.stayflow.support.application.port.outbound.SupportActor
import com.diid.stayflow.support.application.port.outbound.SupportAdminInbox
import com.diid.stayflow.support.application.port.outbound.SupportAdminNotice
import com.diid.stayflow.support.application.port.outbound.SupportAdminNoticeKind
import com.diid.stayflow.support.application.port.outbound.SupportAdmins
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportAgencyContact
import com.diid.stayflow.support.application.port.outbound.SupportAgencyInbox
import com.diid.stayflow.support.application.port.outbound.SupportAgencyNotice
import com.diid.stayflow.support.application.port.outbound.SupportAgencyNoticeKind
import com.diid.stayflow.support.application.port.outbound.SupportAuthorization
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportIdentity
import com.diid.stayflow.support.application.port.outbound.SupportMailRecipient
import com.diid.stayflow.support.application.port.outbound.SupportOwnerInbox
import com.diid.stayflow.support.application.port.outbound.SupportOwnerNotice
import com.diid.stayflow.support.application.port.outbound.SupportOwnerNoticeKind
import com.diid.stayflow.support.application.port.outbound.SupportOwners
import com.diid.stayflow.support.application.port.outbound.SupportSenderContact
import com.diid.stayflow.support.application.port.outbound.SupportSenderRef
import com.diid.stayflow.support.application.port.outbound.SupportSenders
import com.diid.stayflow.support.application.port.outbound.SupportSubscription
import com.diid.stayflow.support.application.port.outbound.SupportTicketFollowUpMail
import com.diid.stayflow.support.application.port.outbound.SupportTicketMail
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.CountOpenSupportTicketsQuery
import com.diid.stayflow.support.application.result.SupportTicketResult
import com.diid.stayflow.support.application.service.ChangeSupportTicketStatusService
import com.diid.stayflow.support.application.service.CountOpenSupportTicketsService
import com.diid.stayflow.support.application.service.OpenAgencyTicketService
import com.diid.stayflow.support.application.service.OpenSupportTicketService
import com.diid.stayflow.support.application.service.ReplySupportTicketService
import com.diid.stayflow.support.application.service.SupportAccess
import com.diid.stayflow.support.application.service.SupportAdminNotices
import com.diid.stayflow.support.application.service.SupportAgencyNotices
import com.diid.stayflow.support.application.service.SupportOwnerNotices
import com.diid.stayflow.support.application.service.SupportTicketNotices
import com.diid.stayflow.support.application.service.TransferSupportTicketService
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportMessageVisibility
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.model.TicketCategory
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.model.TicketStatus
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import com.diid.stayflow.support.domain.service.SupportAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class SupportTicketApplicationTest {
    private val now = Instant.parse("2026-10-29T03:00:00Z")
    private val owner = SupportActor(TicketSender(TicketSenderType.OWNER, "owner"), null)
    private val agency = SupportActor(TicketSender(TicketSenderType.AGENCY, "agency"), null)
    private val agencyMail = listOf("agency@agency.test")
    private val adminMail = listOf("admin-1@admin.test", "admin-2@admin.test")
    private val admin = SupportActor(TicketSender(TicketSenderType.ADMIN, "admin-1"), null)

    private data class SentMail(
        val event: String,
        val ticketId: String,
        val to: List<String>,
    )

    /** In-memory ports: the caller and the hotel's Agency are switched per case. */
    private inner class World(
        agencyId: String?,
        activeAdmins: Set<String> = setOf("admin-1", "admin-2"),
    ) {
        var actor = owner

        /** Whether the hotel's plan is usable; the Staff of a hotel whose plan ended are refused. */
        var planUsable = true
        val hotel = SupportAccommodation("hotel", "owner", agencyId, false, "Asia/Ho_Chi_Minh", "Sông Hàn")

        /** The hotels the current Owner or Agency may list; narrowed to prove the count follows the same scope as the inbox. */
        var owned = setOf(hotel.id)
        val store = linkedMapOf<String, SupportTicket>()
        val messages = mutableListOf<SupportTicketMessage>()
        val agencyNotices = mutableListOf<SupportAgencyNotice>()
        val adminNotices = mutableListOf<SupportAdminNotice>()
        val ownerNotices = mutableListOf<SupportOwnerNotice>()
        val mails = mutableListOf<SentMail>()

        private val work =
            object : SupportUnitOfWork {
                override fun <T> execute(block: () -> T) = block()

                override fun afterRollback(block: () -> Unit) = Unit
            }
        private val identity =
            object : SupportIdentity {
                override fun current() = actor
            }
        private val authorization =
            object : SupportAuthorization {
                override fun require(
                    actor: SupportActor,
                    capability: SupportCapability,
                ) = Unit
            }
        private val properties =
            object : SupportAccommodations {
                override fun ownedIds(
                    ownerId: String?,
                    agencyId: String?,
                ) = owned

                override fun read(
                    id: String,
                    lock: Boolean,
                ) = hotel.takeIf { it.id == id }
            }
        private val senders =
            object : SupportSenders {
                override fun contacts(senders: Set<SupportSenderRef>) = senders.associateWith { SupportSenderContact(null, null, null) }
            }
        val tickets =
            object : SupportTicketRepository {
                override fun inbox(
                    scopes: Set<String>?,
                    handlingParty: HandlingParty?,
                    offset: Int,
                    limit: Int,
                ) = store.values.filter { handlingParty == null || it.handlingParty == handlingParty }

                override fun countOpen(
                    scopes: Set<String>?,
                    handlingParty: HandlingParty?,
                ) = store.values
                    .count {
                        it.status != TicketStatus.COMPLETED &&
                            (scopes == null || it.accommodationId in scopes) &&
                            (handlingParty == null || it.handlingParty == handlingParty)
                    }.toLong()

                override fun find(
                    id: String,
                    lock: Boolean,
                ) = store[id]

                override fun list(
                    accommodationId: String,
                    offset: Int,
                    limit: Int,
                ) = store.values.filter { it.accommodationId == accommodationId }

                override fun listAgency(
                    agencyId: String?,
                    offset: Int,
                    limit: Int,
                ) = store.values.filter { it.agencyId != null && (agencyId == null || it.agencyId == agencyId) }

                override fun nextCodeSequence(
                    scopeId: String,
                    agency: Boolean,
                    prefix: String,
                ) = store.size + 1

                override fun save(ticket: SupportTicket) = ticket.also { store[it.id] = it }

                override fun messages(
                    ticketId: String,
                    offset: Int,
                    limit: Int,
                    visibility: SupportMessageVisibility,
                ) = messages.filter { it.ticketId == ticketId }

                override fun message(id: String) = messages.firstOrNull { it.id == id }

                override fun append(message: SupportTicketMessage) = message.also { messages += it }
            }
        private val subscription =
            SupportSubscription {
                if (!planUsable) throw SupportFailure("SUBSCRIPTION_EXPIRED", SupportFailureKind.FORBIDDEN, "An assigned plan is required")
            }
        private val access = SupportAccess(identity, properties, tickets, SupportAccessPolicy(), authorization, senders, subscription)
        private val agencyInbox = SupportAgencyInbox { agencyNotices += it }
        private val adminInbox = SupportAdminInbox { adminNotices += it }
        private val ownerInbox = SupportOwnerInbox { ownerNotices += it }
        private val admins =
            object : SupportAdmins {
                override fun activeIds() = activeAdmins

                override fun activeContacts() = activeAdmins.sorted().map { SupportMailRecipient("Admin $it", "$it@admin.test") }
            }
        private val agencies =
            object : SupportAgencies {
                override fun names(ids: Set<String>) = ids.associateWith { "Agency A" }

                override fun contacts(ids: Set<String>?) =
                    listOf(SupportAgencyContact("agency", "Agency A", "agency@agency.test", null)).filter { ids == null || it.id in ids }
            }
        private val mail =
            object : SupportTicketMail {
                override fun opened(
                    ticket: SupportTicket,
                    hotel: SupportAccommodation,
                    recipients: List<SupportMailRecipient>,
                ) {
                    mails += SentMail("opened", ticket.id, recipients.map { it.email })
                }

                override fun transferred(
                    ticket: SupportTicket,
                    hotel: SupportAccommodation,
                    recipients: List<SupportMailRecipient>,
                ) {
                    mails += SentMail("transferred", ticket.id, recipients.map { it.email })
                }

                override fun replied(
                    ticket: SupportTicket,
                    hotel: SupportAccommodation,
                    message: SupportTicketMessage,
                    recipients: List<SupportMailRecipient>,
                ) {
                    mails += SentMail("replied", ticket.id, recipients.map { it.email })
                }
            }
        private val owners = SupportOwners { SupportMailRecipient("Owner $it", "$it@owner.test") }
        private val followUp =
            object : SupportTicketFollowUpMail {
                override fun agencyTicketOpened(
                    to: List<SupportMailRecipient>,
                    ticket: SupportTicket,
                    agencyName: String,
                ) {
                    mails += SentMail("agencyTicketOpened", ticket.id, to.map { it.email })
                }

                override fun handlerReplied(
                    to: SupportMailRecipient,
                    ticket: SupportTicket,
                    hotelName: String?,
                    message: SupportTicketMessage,
                ) {
                    mails += SentMail("handlerReplied", ticket.id, listOf(to.email))
                }

                override fun statusChanged(
                    to: SupportMailRecipient,
                    ticket: SupportTicket,
                    hotelName: String?,
                ) {
                    mails += SentMail("statusChanged", ticket.id, listOf(to.email))
                }
            }
        private val notices =
            SupportTicketNotices(
                SupportAgencyNotices(agencyInbox),
                SupportAdminNotices(adminInbox, admins),
                SupportOwnerNotices(ownerInbox, agencies),
                agencies,
                admins,
                mail,
                owners,
                followUp,
            )
        private val clock = Clock.fixed(now, ZoneOffset.UTC)
        private val opening = OpenSupportTicketService(work, access, tickets, notices, clock)
        private val replying = ReplySupportTicketService(work, access, tickets, notices, clock)
        private val transferring = TransferSupportTicketService(work, access, tickets, notices, clock)
        private val changing = ChangeSupportTicketStatusService(work, access, tickets, notices, clock)
        private val counting = CountOpenSupportTicketsService(work, identity, tickets, access)
        private val openingAgency = OpenAgencyTicketService(work, access, tickets, agencies, notices, clock)

        /** The Agency raises a ticket about itself; no hotel is involved. */
        fun openAsAgency(): SupportTicketResult {
            actor = SupportActor(TicketSender(TicketSenderType.AGENCY, "agency"), "agency")
            return openingAgency.execute(OpenAgencyTicketCommand(TicketCategory.AGENCY.first().name, "Our client list is empty."))
        }

        fun replyOnAgencyTicket(
            ticketId: String,
            internal: Boolean = false,
        ) {
            actor = admin
            replying.execute(ReplySupportTicketCommand(null, ticketId, "We are looking.", internal))
        }

        fun changeAgencyTicketStatus(
            ticketId: String,
            status: String,
        ) {
            actor = admin
            changing.execute(ChangeSupportTicketStatusCommand(null, ticketId, status))
        }

        fun open(category: TicketCategory): SupportTicketResult {
            actor = owner
            return opening.execute(OpenSupportTicketCommand(hotel.id, category.name, "The lift is stuck."))
        }

        fun reply(
            ticketId: String,
            by: SupportActor,
            internal: Boolean = false,
        ) {
            actor = by
            replying.execute(ReplySupportTicketCommand(hotel.id, ticketId, "Please send a photo.", internal))
        }

        fun transfer(
            ticketId: String,
            by: SupportActor,
            party: HandlingParty,
        ) {
            actor = by
            transferring.execute(TransferSupportTicketCommand(hotel.id, ticketId, party.name))
        }

        fun changeStatus(
            ticketId: String,
            by: SupportActor,
            status: String,
        ) {
            actor = by
            changing.execute(ChangeSupportTicketStatusCommand(hotel.id, ticketId, status))
        }

        fun openCount(
            by: SupportActor,
            party: String? = null,
            accommodationId: String? = null,
        ): Long {
            actor = by
            return counting.execute(CountOpenSupportTicketsQuery(party, accommodationId)).count
        }

        fun clearNotices() {
            agencyNotices.clear()
            adminNotices.clear()
            ownerNotices.clear()
            mails.clear()
        }
    }

    @Test
    fun `a hotel with an agency starts every ticket with that agency whatever the category`() {
        TicketCategory.HOTEL.forEach { category ->
            val world = World("agency")
            val ticket = world.open(category)
            assertEquals("AGENCY", ticket.handlingParty, "$category")
            assertEquals(setOf("agency"), world.agencyNotices.single().agencyIds, "$category")
            assertTrue(world.adminNotices.isEmpty(), "$category")
            assertEquals(listOf(SentMail("opened", ticket.id, agencyMail)), world.mails, "$category")
        }
    }

    @Test
    fun `a hotel without an agency starts every ticket with Admin and tells every active Admin`() {
        TicketCategory.HOTEL.forEach { category ->
            val world = World(null)
            val ticket = world.open(category)
            assertEquals("ADMIN", ticket.handlingParty, "$category")
            val notice = world.adminNotices.single()
            assertEquals(setOf("admin-1", "admin-2"), notice.adminIds, "$category")
            assertEquals(SupportAdminNoticeKind.SUPPORT_TICKET_OPENED, notice.kind, "$category")
            assertEquals(ticket.id, notice.ticketId, "$category")
            assertEquals("hotel", notice.accommodationId, "$category")
            assertEquals("Sông Hàn", notice.params["hotelName"], "$category")
            assertEquals(category.name, notice.params["category"], "$category")
            assertTrue(world.agencyNotices.isEmpty(), "$category")
            assertEquals(listOf(SentMail("opened", ticket.id, adminMail)), world.mails, "$category")
        }
    }

    @Test
    fun `a hotel reply is told to the party handling the ticket and to nobody else`() {
        val agencyHandled = World("agency")
        val first = agencyHandled.open(TicketCategory.BUG)
        agencyHandled.clearNotices()
        agencyHandled.reply(first.id, owner)
        assertEquals(SupportAgencyNoticeKind.SUPPORT_TICKET_REPLIED, agencyHandled.agencyNotices.single().kind)
        assertTrue(agencyHandled.adminNotices.isEmpty())
        assertEquals(listOf(SentMail("replied", first.id, agencyMail)), agencyHandled.mails)

        val adminHandled = World(null)
        val second = adminHandled.open(TicketCategory.BUG)
        adminHandled.clearNotices()
        adminHandled.reply(second.id, owner)
        val notice = adminHandled.adminNotices.single()
        assertEquals(SupportAdminNoticeKind.SUPPORT_TICKET_REPLIED, notice.kind)
        assertEquals(setOf("admin-1", "admin-2"), notice.adminIds)
        assertEquals("Please send a photo.", notice.params["contentPreview"])
        assertTrue(adminHandled.agencyNotices.isEmpty())
        assertEquals(listOf(SentMail("replied", second.id, adminMail)), adminHandled.mails)
    }

    @Test
    fun `a Staff member's public reply is the hotel speaking, so the handler hears it and the Owner does not`() {
        val staff = SupportActor(TicketSender(TicketSenderType.STAFF, "staff"), "hotel")
        val agencyHandled = World("agency")
        val first = agencyHandled.open(TicketCategory.USAGE)
        agencyHandled.clearNotices()
        agencyHandled.reply(first.id, staff)
        assertEquals(SupportAgencyNoticeKind.SUPPORT_TICKET_REPLIED, agencyHandled.agencyNotices.single().kind)
        assertEquals(listOf(SentMail("replied", first.id, agencyMail)), agencyHandled.mails)
        assertTrue(agencyHandled.adminNotices.isEmpty() && agencyHandled.ownerNotices.isEmpty())

        val adminHandled = World(null)
        val second = adminHandled.open(TicketCategory.USAGE)
        adminHandled.clearNotices()
        adminHandled.reply(second.id, staff)
        assertEquals(SupportAdminNoticeKind.SUPPORT_TICKET_REPLIED, adminHandled.adminNotices.single().kind)
        assertEquals(listOf(SentMail("replied", second.id, adminMail)), adminHandled.mails)
        assertTrue(adminHandled.agencyNotices.isEmpty() && adminHandled.ownerNotices.isEmpty())
    }

    @Test
    fun `a transfer is told to the new handler by notice and mail and an internal note to nobody`() {
        val world = World("agency")
        val ticket = world.open(TicketCategory.USAGE)
        world.clearNotices()
        world.transfer(ticket.id, agency, HandlingParty.ADMIN)
        val toAdmin = world.adminNotices.single()
        assertEquals(SupportAdminNoticeKind.SUPPORT_TICKET_TRANSFERRED, toAdmin.kind)
        assertEquals("hotel", toAdmin.accommodationId)
        assertTrue(world.agencyNotices.isEmpty())
        assertEquals(listOf(SentMail("transferred", ticket.id, adminMail)), world.mails)

        world.clearNotices()
        world.reply(ticket.id, admin, internal = true)
        assertTrue(world.adminNotices.isEmpty() && world.agencyNotices.isEmpty() && world.mails.isEmpty())

        world.transfer(ticket.id, admin, HandlingParty.AGENCY)
        assertEquals(SupportAgencyNoticeKind.SUPPORT_TICKET_TRANSFERRED, world.agencyNotices.single().kind)
        assertTrue(world.adminNotices.isEmpty())
        assertEquals(listOf(SentMail("transferred", ticket.id, agencyMail)), world.mails, "The new handler is mailed either way")
    }

    @Test
    fun `the Owner hears the handler's public reply in the Console and never an internal note or its own side`() {
        TicketCategory.HOTEL.forEach { category ->
            val agencyHandled = World("agency")
            val ticket = agencyHandled.open(category)
            assertTrue(agencyHandled.ownerNotices.isEmpty(), "Opening a ticket tells the handler, not the Owner")
            agencyHandled.reply(ticket.id, agency)
            val notice = agencyHandled.ownerNotices.single()
            assertEquals("owner", notice.ownerId, "$category")
            assertEquals("hotel", notice.accommodationId, "$category")
            assertEquals(ticket.id, notice.ticketId, "$category")
            assertEquals(SupportOwnerNoticeKind.SUPPORT_TICKET_REPLIED, notice.kind, "$category")
            assertEquals(ticket.code, notice.params["ticketCode"], "$category")
            assertEquals(category.name, notice.params["category"], "$category")
            assertEquals("Please send a photo.", notice.params["contentPreview"], "$category")
            assertEquals("Agency A", notice.params["handlerName"], "An Agency handler is named")
            assertEquals(
                listOf(SentMail("handlerReplied", ticket.id, listOf("owner@owner.test"))),
                agencyHandled.mails.filter { it.event == "handlerReplied" },
                "$category",
            )
            agencyHandled.clearNotices()
            agencyHandled.reply(ticket.id, agency, internal = true)
            agencyHandled.reply(ticket.id, owner)
            assertTrue(agencyHandled.ownerNotices.isEmpty(), "An internal note and the hotel's own message tell the Owner nothing")
            assertTrue(agencyHandled.mails.none { it.event == "handlerReplied" }, "Nor does either of them mail the Owner")
        }
        val adminHandled = World(null)
        val ticket = adminHandled.open(TicketCategory.OTHER)
        adminHandled.reply(ticket.id, admin)
        val fromAdmin = adminHandled.ownerNotices.single()
        assertEquals(SupportOwnerNoticeKind.SUPPORT_TICKET_REPLIED, fromAdmin.kind)
        assertEquals(null, fromAdmin.params["handlerName"], "Admin is left for the console to word")
    }

    @Test
    fun `the Owner hears when the handler accepts or completes the ticket`() {
        val world = World("agency")
        val ticket = world.open(TicketCategory.BUG)
        world.changeStatus(ticket.id, agency, "ACCEPTED")
        world.changeStatus(ticket.id, agency, "COMPLETED")
        assertEquals(
            listOf(SupportOwnerNoticeKind.SUPPORT_TICKET_STATUS_CHANGED, SupportOwnerNoticeKind.SUPPORT_TICKET_STATUS_CHANGED),
            world.ownerNotices.map { it.kind },
        )
        assertEquals(listOf("ACCEPTED", "COMPLETED"), world.ownerNotices.map { it.params["status"] })
        assertEquals(
            2,
            world.ownerNotices
                .map { it.eventId }
                .toSet()
                .size,
        )
        assertTrue(world.ownerNotices.all { it.ownerId == "owner" && it.ticketId == ticket.id && it.accommodationId == "hotel" })
        assertEquals(
            listOf(
                SentMail("statusChanged", ticket.id, listOf("owner@owner.test")),
                SentMail("statusChanged", ticket.id, listOf("owner@owner.test")),
            ),
            world.mails.filter { it.event == "statusChanged" },
        )
    }

    @Test
    fun `an Agency opening its own ticket tells every active Admin by notice and mail`() {
        val world = World("agency")
        val ticket = world.openAsAgency()
        assertEquals(setOf("admin-1", "admin-2"), world.adminNotices.single().adminIds)
        assertEquals(listOf(SentMail("agencyTicketOpened", ticket.id, adminMail)), world.mails)
    }

    @Test
    fun `Admin's public reply and status change on an Agency ticket reach that Agency by mail and an internal note does not`() {
        val world = World("agency")
        val ticket = world.openAsAgency()
        world.clearNotices()
        world.replyOnAgencyTicket(ticket.id, internal = true)
        assertTrue(world.mails.isEmpty(), "An internal note stays inside the handling side")
        world.replyOnAgencyTicket(ticket.id)
        world.changeAgencyTicketStatus(ticket.id, "ACCEPTED")
        assertEquals(
            listOf(SentMail("handlerReplied", ticket.id, agencyMail), SentMail("statusChanged", ticket.id, agencyMail)),
            world.mails,
        )
    }

    @Test
    fun `the sidebar count is what the actor lists and has not completed, within the party asked for`() {
        val world = World("agency")
        val bug = world.open(TicketCategory.BUG)
        val usage = world.open(TicketCategory.USAGE)
        assertEquals(2, world.openCount(owner))
        assertEquals(2, world.openCount(agency, "AGENCY"))
        assertEquals(0, world.openCount(admin, "ADMIN"))
        world.changeStatus(bug.id, agency, "ACCEPTED")
        assertEquals(2, world.openCount(agency, "AGENCY"))
        world.changeStatus(bug.id, agency, "COMPLETED")
        assertEquals(1, world.openCount(agency, "AGENCY"))
        world.transfer(usage.id, agency, HandlingParty.ADMIN)
        assertEquals(0, world.openCount(agency, "AGENCY"))
        assertEquals(1, world.openCount(admin, "ADMIN"))
        assertEquals(1, world.openCount(admin))
        assertEquals(1, world.openCount(owner))
    }

    @Test
    fun `a Staff of a hotel without a usable plan is refused support while the Owner Agency and Admin keep it`() {
        val staff = SupportActor(TicketSender(TicketSenderType.STAFF, "staff"), "hotel")
        val world = World("agency")
        val ticket = world.open(TicketCategory.USAGE)
        world.reply(ticket.id, staff)
        assertEquals(1, world.openCount(staff))
        world.planUsable = false
        val refusals =
            listOf(
                { world.reply(ticket.id, staff) },
                { world.changeStatus(ticket.id, staff, "ACCEPTED") },
                { world.openCount(staff) },
            )
        for (call in refusals) assertEquals("SUBSCRIPTION_EXPIRED", assertThrows(SupportFailure::class.java) { call() }.code)
        // Renewing is arranged through support, so the Owner keeps it; platform actors are not hotel Staff.
        world.reply(ticket.id, owner)
        assertEquals(1, world.openCount(owner))
        assertEquals(1, world.openCount(agency, "AGENCY"))
        assertEquals(1, world.openCount(admin))
        world.planUsable = true
        assertEquals(1, world.openCount(staff))
    }

    @Test
    fun `the count reaches only hotels the actor may list and one hotel can be asked for`() {
        val world = World("agency")
        world.open(TicketCategory.BUG)
        assertEquals(1, world.openCount(owner, accommodationId = "hotel"))
        assertEquals(0, world.openCount(owner, accommodationId = "elsewhere"))
        assertEquals(0, world.openCount(admin, accommodationId = "elsewhere"))
        assertEquals(1, world.openCount(admin, accommodationId = "hotel"))
        world.owned = setOf("elsewhere")
        assertEquals(0, world.openCount(owner))
        assertEquals(0, world.openCount(owner, accommodationId = "hotel"))
        assertEquals(0, world.openCount(agency, "AGENCY"))
        assertEquals(1, world.openCount(admin, "AGENCY"))
        world.owned = emptySet()
        assertEquals(0, world.openCount(agency))
    }

    @Test
    fun `an Agency member limited to some hotels counts only those hotels`() {
        fun member(vararg hotels: String) =
            SupportActor(TicketSender(TicketSenderType.AGENCY, "agency"), null, agencyAccommodationIds = hotels.toSet())

        val world = World("agency")
        world.open(TicketCategory.BUG)
        world.owned = setOf("hotel", "other-hotel")
        assertEquals(1, world.openCount(agency, "AGENCY"))
        assertEquals(1, world.openCount(member("hotel", "other-hotel"), "AGENCY"))
        assertEquals(1, world.openCount(member("hotel"), "AGENCY"))
        assertEquals(0, world.openCount(member("other-hotel"), "AGENCY"))
        assertEquals(0, world.openCount(member(), "AGENCY"))
    }

    @Test
    fun `an unknown handling party is refused instead of counted`() {
        val world = World("agency")
        val failure = assertThrows(SupportFailure::class.java) { world.openCount(admin, "NOBODY") }
        assertEquals(SupportFailureKind.INVALID_INPUT, failure.kind)
    }

    @Test
    fun `nothing is raised when no Admin is active`() {
        val world = World(null, activeAdmins = emptySet())
        world.open(TicketCategory.BUG)
        assertTrue(world.adminNotices.isEmpty())
        assertTrue(world.mails.none { it.to.isNotEmpty() })
    }
}
