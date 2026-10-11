package com.diid.stayflow.support

import com.diid.stayflow.support.application.command.ChangeTrialRequestStatusCommand
import com.diid.stayflow.support.application.command.ClaimTrialRequestCommand
import com.diid.stayflow.support.application.command.ReleaseTrialRequestCommand
import com.diid.stayflow.support.application.command.SubmitTrialRequestCommand
import com.diid.stayflow.support.application.port.outbound.SupportActor
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportAgencyContact
import com.diid.stayflow.support.application.port.outbound.SupportAgencyInbox
import com.diid.stayflow.support.application.port.outbound.SupportAuthorization
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportIdentity
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.port.outbound.TrialAgencyAssignments
import com.diid.stayflow.support.application.port.outbound.TrialRequestCaptchaVerdict
import com.diid.stayflow.support.application.port.outbound.TrialRequestMail
import com.diid.stayflow.support.application.query.ListTrialRequestsQuery
import com.diid.stayflow.support.application.service.ChangeTrialRequestStatusService
import com.diid.stayflow.support.application.service.ClaimTrialRequestService
import com.diid.stayflow.support.application.service.ListTrialRequestsService
import com.diid.stayflow.support.application.service.ReleaseTrialRequestService
import com.diid.stayflow.support.application.service.SubmitTrialRequestService
import com.diid.stayflow.support.application.service.SupportAgencyNotices
import com.diid.stayflow.support.application.service.TrialRequestAccess
import com.diid.stayflow.support.application.service.TrialRequestResults
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind
import com.diid.stayflow.support.domain.exception.forbidden
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.model.TrialRequestFilter
import com.diid.stayflow.support.domain.model.TrialRequestStatus
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository
import com.diid.stayflow.support.domain.service.TrialRequestPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class TrialRequestApplicationTest {
    private val now = Instant.parse("2026-09-13T00:00:00Z")
    private val agencyA = SupportActor(TicketSender(TicketSenderType.AGENCY, "agency-a"), null)
    private val agencyB = SupportActor(TicketSender(TicketSenderType.AGENCY, "agency-b"), null)
    private val admin = SupportActor(TicketSender(TicketSenderType.ADMIN, "admin"), null)
    private val owner = SupportActor(TicketSender(TicketSenderType.OWNER, "owner"), null)

    /** In-memory ports: the caller is switched per call and permissions are denied by listing them. */
    private inner class World {
        var actor = agencyA
        val denied = mutableSetOf<SupportCapability>()
        val store = linkedMapOf<String, TrialRequest>()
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
                ) {
                    if (capability in denied) forbidden()
                }
            }
        val repository =
            object : TrialRequestRepository {
                override fun list(
                    filter: TrialRequestFilter,
                    offset: Int,
                    limit: Int,
                ) = visible(filter)
                    .filter { filter.status == null || it.status == filter.status }
                    .sortedWith(compareByDescending<TrialRequest> { it.createdAt }.thenBy { it.id })
                    .drop(offset)
                    .take(limit)

                override fun visibleIds(filter: TrialRequestFilter) = visible(filter).map { it.id }.toSet()

                override fun counts(filter: TrialRequestFilter) =
                    visible(filter)
                        .groupingBy { it.status }
                        .eachCount()
                        .mapValues { it.value.toLong() }

                private fun visible(filter: TrialRequestFilter) =
                    store.values.filter {
                        (
                            filter.viewer.type != TicketSenderType.AGENCY || it.status == TrialRequestStatus.OPEN ||
                                it.claimedByAgencyId == filter.viewer.id
                        ) &&
                            (filter.claimedByAgencyId == null || it.claimedByAgencyId == filter.claimedByAgencyId) &&
                            (filter.allowedIds == null || it.status == TrialRequestStatus.OPEN || it.id in filter.allowedIds)
                    }

                override fun find(
                    id: String,
                    lock: Boolean,
                ) = store[id]

                override fun save(request: TrialRequest) = request.also { store[it.id] = it }

                override fun lockSubmissions() {
                    calls += "lock"
                }

                override fun findActive(
                    emailKey: String,
                    phoneKey: String,
                ) = store.values
                    .firstOrNull {
                        it.active && (
                            TrialRequest.emailKey(
                                it.email,
                            ) == emailKey || it.phoneKey == phoneKey
                        )
                    }.also {
                        calls += "findActive"
                    }

                override fun codeExists(code: String): Boolean {
                    checkedCodes += code
                    return collisions-- > 0 || store.values.any { it.code == code }
                }
            }

        /** Repository calls a submission makes, in order. */
        val calls = mutableListOf<String>()

        /** How many generated codes the repository reports as taken before accepting one. */
        var collisions = 0
        val checkedCodes = mutableListOf<String>()
        private val access = TrialRequestAccess(identity, repository, TrialRequestPolicy(), authorization)

        /** Active Agencies with contacts; agency-b has no phone. */
        val directory =
            linkedMapOf(
                "agency-a" to SupportAgencyContact("agency-a", "Agency A", "a@agency.test", "0902000001"),
                "agency-b" to SupportAgencyContact("agency-b", "Agency B", "b@agency.test", null),
            )
        private val agencies =
            object : SupportAgencies {
                override fun names(ids: Set<String>) = ids.associateWith { "Agency " + it.removePrefix("agency-").uppercase() }

                override fun contacts(ids: Set<String>?) = directory.values.filter { ids == null || it.id in ids }
            }

        /** Every mail the services asked for, in order, as "kind code recipient". */
        val mails = mutableListOf<String>()
        private val mail =
            object : TrialRequestMail {
                override fun received(request: TrialRequest) {
                    mails += "received ${request.code} ${request.email} ${request.language}"
                }

                override fun announced(
                    request: TrialRequest,
                    agencies: List<SupportAgencyContact>,
                ) {
                    agencies.forEach { mails += "announced ${request.code} ${it.email}" }
                }

                override fun released(request: TrialRequest) {
                    mails += "released ${request.code} ${request.email}"
                }

                override fun claimed(
                    request: TrialRequest,
                    agency: SupportAgencyContact,
                ) {
                    mails += "claimed ${request.code} ${request.email} ${agency.email}"
                }

                override fun completed(
                    request: TrialRequest,
                    agency: SupportAgencyContact,
                ) {
                    mails += "completed ${request.code} ${request.email} ${agency.email}"
                }

                override fun cancelled(request: TrialRequest) {
                    mails += "cancelled ${request.code} ${request.email} ${request.cancelReason}"
                }
            }

        /** Every console notice, in order, as "kind code agencies permission". */
        val notices = mutableListOf<String>()
        private val inbox =
            SupportAgencyNotices(
                SupportAgencyInbox {
                    notices += "${it.kind} ${it.params["requestCode"]} ${it.agencyIds.sorted()} ${it.capability?.permission}"
                },
            )
        private val results = TrialRequestResults(agencies, TrialRequestPolicy())
        private val clock = Clock.fixed(now, ZoneOffset.UTC)
        var verdict = TrialRequestCaptchaVerdict.PASSED
        val tokens = mutableListOf<String>()
        val submit =
            SubmitTrialRequestService(work, repository, clock, agencies, mail, { token -> verdict.also { tokens += token } }, inbox)
        val list = ListTrialRequestsService(work, access, repository, results)
        val assignedClients = mutableMapOf<String, Pair<String, String>>()
        private val assignments =
            object : TrialAgencyAssignments {
                override fun lockClaimant(
                    accountId: String,
                    organizationId: String,
                ) = Unit

                override fun claimed(
                    trialId: String,
                    accountId: String,
                    organizationId: String,
                ) {
                    assignedClients[trialId] =
                        accountId to organizationId
                }

                override fun released(trialId: String) {
                    assignedClients.remove(trialId)
                }
            }
        val claim = ClaimTrialRequestService(work, access, repository, results, clock, agencies, mail, assignments)
        val status = ChangeTrialRequestStatusService(work, access, repository, results, agencies, mail, clock)
        val release = ReleaseTrialRequestService(work, access, repository, results, agencies, inbox, clock, assignments, mail)

        private var visitors = 0

        /** Each call is a different visitor, so the duplicate guard never refuses it: an1@… with 0901000001, then an2@…. */
        fun submitted(need: String = "Demo"): String {
            val n = ++visitors
            return submit
                .execute(
                    SubmitTrialRequestCommand("Nguyễn Văn An", "09010000%02d".format(n), "an$n@example.test", need, null, "token", "vi"),
                ).id
        }

        fun cancel(
            id: String,
            reason: String?,
            note: String? = null,
        ) = status.execute(ChangeTrialRequestStatusCommand(id, "CANCELLED", reason, note))

        fun `as`(who: SupportActor) = apply { actor = who }
    }

    private fun failure(block: () -> Unit) = assertThrows(SupportFailure::class.java, block).kind

    @Test fun `public submission needs no identity and opens a coded request`() {
        val world = World().`as`(owner)
        val result = world.submit.execute(SubmitTrialRequestCommand(" An ", "0901", "an@example.test", "Demo", " ", "token", "vi"))
        assertEquals("OPEN", result.status)
        assertTrue(result.code.startsWith("TR-"))
        assertEquals("An", result.fullName)
        assertNull(result.note)
        assertNull(result.claimedByAgencyId)
        assertEquals(now, result.createdAt)
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure {
                world.submit.execute(SubmitTrialRequestCommand("An", "0901", "bad", "Demo", null, "token", "vi"))
            },
        )
    }

    @Test fun `a request is stored only after the captcha passes and fails closed when it cannot be checked`() {
        val world = World()
        val form = { token: String? -> SubmitTrialRequestCommand("An", "0901", "an@example.test", "Demo", null, token, "vi") }
        val missing = assertThrows(SupportFailure::class.java) { world.submit.execute(form(" ")) }
        assertEquals("SUPPORT_CAPTCHA_FAILED", missing.code)
        assertEquals(SupportFailureKind.INVALID_INPUT, missing.kind)
        assertTrue(world.tokens.isEmpty())
        world.verdict = TrialRequestCaptchaVerdict.REJECTED
        assertEquals("SUPPORT_CAPTCHA_FAILED", assertThrows(SupportFailure::class.java) { world.submit.execute(form("bad")) }.code)
        world.verdict = TrialRequestCaptchaVerdict.UNAVAILABLE
        val outage = assertThrows(SupportFailure::class.java) { world.submit.execute(form("any")) }
        assertEquals("SUPPORT_CAPTCHA_UNAVAILABLE", outage.code)
        assertEquals(SupportFailureKind.UNAVAILABLE, outage.kind)
        assertTrue(world.store.isEmpty())
        world.verdict = TrialRequestCaptchaVerdict.PASSED
        world.submit.execute(form(" solved "))
        assertEquals(listOf("bad", "any", "solved"), world.tokens)
        assertEquals(1, world.store.size)
        assertEquals(3, world.mails.size)
    }

    @Test fun `first Agency claims and every later claimer conflicts`() {
        val world = World()
        val id = world.submitted()
        val claimed = world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        assertEquals("CLAIMED", claimed.status)
        assertEquals("agency-a", claimed.claimedByAgencyId)
        assertEquals(now, claimed.claimedAt)
        assertEquals(SupportFailureKind.CONFLICT, failure { world.`as`(agencyB).claim.execute(ClaimTrialRequestCommand(id)) })
        assertEquals("agency-a", world.store.getValue(id).claimedByAgencyId)
        assertEquals(SupportFailureKind.NOT_FOUND, failure { world.`as`(agencyB).claim.execute(ClaimTrialRequestCommand("missing")) })
    }

    @Test fun `claiming is reserved to Agencies holding the permission`() {
        val world = World()
        val id = world.submitted()
        assertEquals(SupportFailureKind.FORBIDDEN, failure { world.`as`(admin).claim.execute(ClaimTrialRequestCommand(id)) })
        assertEquals(SupportFailureKind.FORBIDDEN, failure { world.`as`(owner).claim.execute(ClaimTrialRequestCommand(id)) })
        world.denied += SupportCapability.TRIAL_CLAIM
        assertEquals(SupportFailureKind.FORBIDDEN, failure { world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id)) })
        assertEquals(TrialRequestStatus.OPEN, world.store.getValue(id).status)
    }

    @Test fun `only the claiming Agency or Admin closes a request`() {
        val world = World()
        val id = world.submitted()
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        assertEquals(
            SupportFailureKind.FORBIDDEN,
            failure { world.`as`(agencyB).status.execute(ChangeTrialRequestStatusCommand(id, "COMPLETED")) },
        )
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure { world.`as`(agencyA).status.execute(ChangeTrialRequestStatusCommand(id, "OPEN")) },
        )
        assertEquals(
            "COMPLETED",
            world
                .`as`(agencyA)
                .status
                .execute(ChangeTrialRequestStatusCommand(id, "COMPLETED"))
                .status,
        )
        assertEquals(
            SupportFailureKind.CONFLICT,
            failure { world.`as`(admin).cancel(id, "UNREACHABLE") },
        )
        val open = world.submitted("Second")
        assertEquals(
            SupportFailureKind.FORBIDDEN,
            failure {
                world.`as`(agencyA).cancel(open, "UNREACHABLE")
            },
        )
        assertEquals(
            "CANCELLED",
            world
                .`as`(admin)
                .cancel(open, "UNREACHABLE")
                .status,
        )
    }

    @Test fun `Admin releases a claimed request back to the pool`() {
        val world = World()
        val id = world.submitted()
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        assertEquals(SupportFailureKind.FORBIDDEN, failure { world.`as`(agencyA).release.execute(ReleaseTrialRequestCommand(id)) })
        val released = world.`as`(admin).release.execute(ReleaseTrialRequestCommand(id))
        assertEquals("OPEN", released.status)
        assertNull(released.claimedByAgencyId)
        assertEquals(
            "agency-b",
            world
                .`as`(agencyB)
                .claim
                .execute(ClaimTrialRequestCommand(id))
                .claimedByAgencyId,
        )
        assertEquals(
            SupportFailureKind.CONFLICT,
            failure { world.`as`(admin).release.execute(ReleaseTrialRequestCommand(world.submitted())) },
        )
    }

    @Test fun `a lost claim names the Agency that was first`() {
        val world = World()
        val id = world.submitted()
        assertEquals(
            "Agency A",
            world
                .`as`(agencyA)
                .claim
                .execute(ClaimTrialRequestCommand(id))
                .claimedByAgencyName,
        )
        val lost = assertThrows(SupportFailure::class.java) { world.`as`(agencyB).claim.execute(ClaimTrialRequestCommand(id)) }
        assertEquals(SupportFailureKind.CONFLICT, lost.kind)
        assertEquals("Trial request is already claimed by Agency A", lost.message)
    }

    @Test fun `Agency sees the shared open pool and its own claims while Admin sees all`() {
        val world = World()
        val open = world.submitted("Open")
        val mine = world.submitted("Mine")
        val theirs = world.submitted("Theirs")
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(mine))
        world.`as`(agencyB).claim.execute(ClaimTrialRequestCommand(theirs))
        val seenByA =
            world
                .`as`(agencyA)
                .list
                .execute(ListTrialRequestsQuery())
                .items
                .associateBy { it.id }
        assertEquals(setOf(open, mine), seenByA.keys)
        assertEquals("0901000001", seenByA.getValue(open).phone)
        assertEquals("an2@example.test", seenByA.getValue(mine).email)
        assertEquals("Agency A", seenByA.getValue(mine).claimedByAgencyName)
        assertNull(seenByA.getValue(open).claimedByAgencyName)
        val seenByAdmin =
            world
                .`as`(admin)
                .list
                .execute(ListTrialRequestsQuery())
                .items
        assertEquals(3, seenByAdmin.size)
        assertTrue(seenByAdmin.all { it.phone != null && it.email != null })
        assertEquals(
            listOf(open),
            world
                .`as`(admin)
                .list
                .execute(ListTrialRequestsQuery(status = "OPEN"))
                .items
                .map { it.id },
        )
        assertEquals(SupportFailureKind.INVALID_INPUT, failure { world.`as`(admin).list.execute(ListTrialRequestsQuery(status = "NEW")) })
        assertEquals(SupportFailureKind.INVALID_INPUT, failure { world.`as`(admin).list.execute(ListTrialRequestsQuery(size = 0)) })
        assertEquals(SupportFailureKind.FORBIDDEN, failure { world.`as`(owner).list.execute(ListTrialRequestsQuery()) })
        world.denied += SupportCapability.TRIAL_READ
        assertEquals(SupportFailureKind.FORBIDDEN, failure { world.`as`(agencyA).list.execute(ListTrialRequestsQuery()) })
    }

    @Test fun `listing pages with a look-ahead flag`() {
        val world = World()
        repeat(3) { world.submitted("Need $it") }
        val first = world.`as`(admin).list.execute(ListTrialRequestsQuery(page = 0, size = 2))
        assertEquals(2, first.items.size)
        assertTrue(first.hasNext)
        val second = world.`as`(admin).list.execute(ListTrialRequestsQuery(page = 1, size = 2))
        assertEquals(1, second.items.size)
        assertFalse(second.hasNext)
    }

    @Test fun `submission mails the visitor in the form language and announces to every active Agency`() {
        val world = World()
        val code = world.submit.execute(SubmitTrialRequestCommand("An", "0901", "an@example.test", "Demo", null, "token", "ko")).code
        assertEquals(
            listOf("received $code an@example.test ko", "announced $code a@agency.test", "announced $code b@agency.test"),
            world.mails,
        )
        assertEquals(
            "ko",
            world.store.values
                .single()
                .language,
        )
        world.mails.clear()
        world.directory.clear()
        world.submitted()
        assertEquals(1, world.mails.size)
        assertTrue(world.mails.single().startsWith("received "))
    }

    @Test fun `submission and release tell every active Agency allowed to read trial requests in the console`() {
        val world = World()
        val code = world.store[world.submitted()]!!.code
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(world.store.keys.single()))
        world.`as`(admin).release.execute(ReleaseTrialRequestCommand(world.store.keys.single()))
        assertEquals(
            listOf(
                "TRIAL_REQUEST_SUBMITTED $code [agency-a, agency-b] admin.trial.read",
                "TRIAL_REQUEST_RELEASED $code [agency-a, agency-b] admin.trial.read",
            ),
            world.notices,
        )
        world.notices.clear()
        world.directory.clear()
        world.submitted()
        assertTrue(world.notices.isEmpty())
    }

    @Test fun `a rejected or invalid submission mails nobody`() {
        val world = World()
        world.verdict = TrialRequestCaptchaVerdict.REJECTED
        assertThrows(SupportFailure::class.java) { world.submitted() }
        world.verdict = TrialRequestCaptchaVerdict.PASSED
        assertThrows(SupportFailure::class.java) {
            world.submit.execute(SubmitTrialRequestCommand("An", "0901", "an@example.test", "Demo", null, "token", "fr"))
        }
        assertTrue(world.mails.isEmpty())
        assertTrue(world.notices.isEmpty())
        assertTrue(world.store.isEmpty())
    }

    @Test fun `each claim mails the visitor about the claiming Agency`() {
        val world = World()
        val id = world.submitted()
        val code = world.store.getValue(id).code
        world.mails.clear()
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        assertEquals(listOf("claimed $code an1@example.test a@agency.test"), world.mails)
        assertThrows(SupportFailure::class.java) { world.`as`(agencyB).claim.execute(ClaimTrialRequestCommand(id)) }
        assertEquals(1, world.mails.size)
    }

    @Test fun `completing mails the visitor about the claiming Agency whoever closes it`() {
        val world = World()
        val byAgency = world.submitted()
        val byAdmin = world.submitted()
        listOf(byAgency, byAdmin).forEach { world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(it)) }
        world.mails.clear()
        world.`as`(agencyA).status.execute(ChangeTrialRequestStatusCommand(byAgency, "COMPLETED"))
        world.`as`(admin).status.execute(ChangeTrialRequestStatusCommand(byAdmin, "COMPLETED"))
        assertEquals(
            listOf(byAgency, byAdmin).map { world.store.getValue(it).let { r -> "completed ${r.code} ${r.email} a@agency.test" } },
            world.mails,
        )
    }

    @Test fun `cancelling mails the visitor for its reason except an invalid or spam request`() {
        val world = World()
        val ids = listOf("UNREACHABLE", "NO_LONGER_NEEDED", "OTHER", "INVALID").associateWith { world.submitted() }
        ids.values.forEach { world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(it)) }
        world.mails.clear()
        ids.forEach { (reason, id) ->
            world.`as`(agencyA).cancel(
                id,
                reason,
                if (reason ==
                    "OTHER"
                ) {
                    "Khách đã dùng phần mềm khác"
                } else {
                    null
                },
            )
        }
        assertEquals(
            listOf("UNREACHABLE", "NO_LONGER_NEEDED", "OTHER").map {
                world.store.getValue(ids.getValue(it)).let { r -> "cancelled ${r.code} ${r.email} $it" }
            },
            world.mails,
        )
        assertEquals(TrialRequestStatus.CANCELLED, world.store.getValue(ids.getValue("INVALID")).status)
    }

    @Test fun `cancelling needs a known reason a note for OTHER and completing takes no reason`() {
        val world = World()
        val id = world.submitted()
        world.`as`(admin)
        for (reason in listOf(null, "", "SPAM")) {
            val refused = assertThrows(SupportFailure::class.java) { world.cancel(id, reason) }
            assertEquals(SupportFailureKind.INVALID_INPUT, refused.kind)
            assertEquals("cancelReason", refused.params["field"])
        }
        assertEquals(SupportFailureKind.INVALID_INPUT, failure { world.cancel(id, "OTHER") })
        assertEquals(SupportFailureKind.INVALID_INPUT, failure { world.cancel(id, "OTHER", "  ") })
        assertEquals(SupportFailureKind.INVALID_INPUT, failure { world.cancel(id, "INVALID", "n".repeat(501)) })
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure { world.status.execute(ChangeTrialRequestStatusCommand(id, "COMPLETED", "UNREACHABLE")) },
        )
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure { world.status.execute(ChangeTrialRequestStatusCommand(id, "COMPLETED", null, "note")) },
        )
        assertEquals(TrialRequestStatus.CLAIMED, world.store.getValue(id).status)
        world.mails.clear()
        val cancelled = world.cancel(id, "OTHER", " Sai thông tin ")
        assertEquals("OTHER", cancelled.cancelReason)
        assertEquals("Sai thông tin", cancelled.cancelNote)
        assertEquals(1, world.mails.size)
    }

    @Test fun `the cancel reason and note show to the holding Agency and Admin only`() {
        val world = World()
        val id = world.submitted()
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        world.cancel(id, "OTHER", "Khách hẹn quý sau")
        val reason = { who: SupportActor ->
            world
                .`as`(who)
                .list
                .execute(ListTrialRequestsQuery())
                .items
                .single()
                .let { it.cancelReason to it.cancelNote }
        }
        assertEquals("OTHER" to "Khách hẹn quý sau", reason(agencyA))
        assertEquals("OTHER" to "Khách hẹn quý sau", reason(admin))
        assertTrue(
            world
                .`as`(agencyB)
                .list
                .execute(ListTrialRequestsQuery())
                .items
                .isEmpty(),
        )
        val unclaimed = world.submitted()
        world.`as`(admin).cancel(unclaimed, "INVALID", "Số ảo")
        val seen = { who: SupportActor ->
            world
                .`as`(who)
                .list
                .execute(ListTrialRequestsQuery())
                .items
                .single { it.id == unclaimed }
        }
        assertEquals("INVALID", seen(admin).cancelReason)
        assertTrue(
            world
                .`as`(agencyA)
                .list
                .execute(ListTrialRequestsQuery())
                .items
                .none { it.id == unclaimed },
        )
    }

    @Test fun `an email or phone with an open or claimed request cannot register again`() {
        val world = World()
        val form = { phone: String, email: String ->
            SubmitTrialRequestCommand("An", phone, email, "Demo", null, "token", "vi")
        }
        val first = world.submit.execute(form("0901 000 777", "an@example.test"))
        world.mails.clear()
        world.notices.clear()
        for ((phone, email) in listOf("0909999999" to " AN@Example.test ", "+84 901-000-777" to "other@example.test")) {
            val refused = assertThrows(SupportFailure::class.java) { world.submit.execute(form(phone, email)) }
            assertEquals("SUPPORT_TRIAL_DUPLICATE", refused.code)
            assertEquals(SupportFailureKind.CONFLICT, refused.kind)
            assertFalse(refused.message.contains(first.code))
        }
        assertEquals(1, world.store.size)
        assertTrue(world.mails.isEmpty())
        assertTrue(world.notices.isEmpty())
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(first.id))
        assertEquals(
            "SUPPORT_TRIAL_DUPLICATE",
            assertThrows(SupportFailure::class.java) {
                world.submit.execute(form("0901000777", "x@example.test"))
            }.code,
        )
        world.`as`(agencyA).status.execute(ChangeTrialRequestStatusCommand(first.id, "COMPLETED"))
        val again = world.submit.execute(form("0901000777", "an@example.test"))
        world.`as`(admin).cancel(again.id, "INVALID")
        world.submit.execute(form("0901000777", "an@example.test"))
        assertEquals(3, world.store.size)
    }

    @Test fun `submission locks before checking contacts and codes and draws a fresh code on a repeat`() {
        val world = World()
        world.collisions = 2
        val code = world.submit.execute(SubmitTrialRequestCommand("An", "0901", "an@example.test", "Demo", null, "token", "vi")).code
        assertEquals(listOf("lock", "findActive"), world.calls)
        assertEquals(3, world.checkedCodes.size)
        assertEquals(world.checkedCodes.last(), code)
        assertTrue(world.checkedCodes.all { Regex("TR-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}").matches(it) }, world.checkedCodes.toString())
        world.collisions = Int.MAX_VALUE
        assertThrows(IllegalStateException::class.java) {
            world.submit.execute(SubmitTrialRequestCommand("Bình", "0902", "binh@example.test", "Demo", null, "token", "vi"))
        }
        assertEquals(1, world.store.size)
    }

    @Test fun `completing a request whose Agency has closed since mails nobody`() {
        val world = World()
        val id = world.submitted()
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        world.directory.remove("agency-a")
        world.mails.clear()
        world.`as`(admin).status.execute(ChangeTrialRequestStatusCommand(id, "COMPLETED"))
        assertEquals(TrialRequestStatus.COMPLETED, world.store.getValue(id).status)
        assertTrue(world.mails.isEmpty())
    }

    @Test fun `re-claim after release mails the visitor about the new Agency`() {
        val world = World()
        val id = world.submitted()
        val code = world.store.getValue(id).code
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        world.`as`(admin).release.execute(ReleaseTrialRequestCommand(id))
        world.mails.clear()
        world.`as`(agencyB).claim.execute(ClaimTrialRequestCommand(id))
        assertEquals(listOf("claimed $code an1@example.test b@agency.test"), world.mails)
    }

    @Test fun `releasing a claimed request mails the other Agencies and the visitor but not the Agency that let go`() {
        val world = World()
        val id = world.submitted()
        val code = world.store.getValue(id).code
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        world.mails.clear()
        world.`as`(admin).release.execute(ReleaseTrialRequestCommand(id))
        assertEquals(listOf("announced $code b@agency.test", "released $code an1@example.test"), world.mails)
    }

    @Test fun `a release Admin may not make mails nobody`() {
        val world = World()
        val id = world.submitted()
        world.`as`(agencyA).claim.execute(ClaimTrialRequestCommand(id))
        world.mails.clear()
        assertEquals(SupportFailureKind.FORBIDDEN, failure { world.`as`(agencyA).release.execute(ReleaseTrialRequestCommand(id)) })
        assertTrue(world.mails.isEmpty())
    }
}
