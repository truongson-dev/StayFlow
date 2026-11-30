package com.diid.stayflow.task

import com.diid.stayflow.booking.adapter.outbound.crosscontext.TaskBookingInspectionsAdapter
import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.model.BookingCheckout
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.task.application.command.AssignTaskCommand
import com.diid.stayflow.task.application.command.CompleteTaskCommand
import com.diid.stayflow.task.application.command.ReassignTaskCommand
import com.diid.stayflow.task.application.command.ReleaseTaskCommand
import com.diid.stayflow.task.application.command.TaskCommand
import com.diid.stayflow.task.application.port.inbound.CancelCheckoutInspectionsUseCase
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutInspectionTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskAuthorization
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskGuestNames
import com.diid.stayflow.task.application.port.outbound.TaskHousekeepingConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskIdentity
import com.diid.stayflow.task.application.port.outbound.TaskNotifications
import com.diid.stayflow.task.application.port.outbound.TaskOrders
import com.diid.stayflow.task.application.port.outbound.TaskProcessCapture
import com.diid.stayflow.task.application.port.outbound.TaskProperty
import com.diid.stayflow.task.application.port.outbound.TaskReservationAccess
import com.diid.stayflow.task.application.port.outbound.TaskRooms
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskStaffDirectory
import com.diid.stayflow.task.application.port.outbound.TaskStayHousekeeping
import com.diid.stayflow.task.application.port.outbound.TaskSubscription
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.ListTasksQuery
import com.diid.stayflow.task.application.query.ReadTaskNotificationEligibilityQuery
import com.diid.stayflow.task.application.query.TaskQuery
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.service.AssignTaskService
import com.diid.stayflow.task.application.service.ClaimTaskService
import com.diid.stayflow.task.application.service.CompleteTaskService
import com.diid.stayflow.task.application.service.ListEligibleTaskStaffService
import com.diid.stayflow.task.application.service.ListTasksService
import com.diid.stayflow.task.application.service.ReadTaskNotificationDeliveryPolicyService
import com.diid.stayflow.task.application.service.ReadTaskOutcomesService
import com.diid.stayflow.task.application.service.ReadTaskService
import com.diid.stayflow.task.application.service.ReassignTaskService
import com.diid.stayflow.task.application.service.ReleaseTaskService
import com.diid.stayflow.task.application.service.RoomTaskIssuer
import com.diid.stayflow.task.application.service.TaskAccess
import com.diid.stayflow.task.application.service.TaskBroadcast
import com.diid.stayflow.task.application.service.TaskEscalation
import com.diid.stayflow.task.application.service.TaskHistory
import com.diid.stayflow.task.application.service.TaskProcessProgress
import com.diid.stayflow.task.application.service.TaskRelease
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskAccommodation
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskRoom
import com.diid.stayflow.task.domain.model.TaskStaff
import com.diid.stayflow.task.domain.model.TaskStaffAccess
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Answers.RETURNS_DEFAULTS
import org.mockito.Mockito.mock
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class CheckoutReceptionTest {
    private val now = Instant.parse("2026-10-30T04:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private var actor = TaskActor("STAFF", "reception", "hotel")
    private var duty = setOf("housekeeper", "reception")
    private val permissions = setOf("task.task.read", "task.task.claim", "task.task.complete", "task.task.assign")
    private val grants =
        mutableMapOf(
            "housekeeper" to TaskStaffAccess(setOf("housekeeper"), permissions),
            "reception" to TaskStaffAccess(setOf("receptionist"), permissions),
        )
    private var authorizationReads = 0
    private var snapshotReads = 0
    private var dutyReads = 0
    private var configurationReads = 0
    private val directory =
        mock(TaskStaffDirectory::class.java) { call ->
            when (call.method.name) {
                "onDuty" -> {
                    dutyReads++
                    duty.map { TaskStaff(it, it) }
                }

                "active" -> {
                    call.arguments[0] == "hotel" && call.arguments[1] in grants
                }

                else -> {
                    RETURNS_DEFAULTS.answer(call)
                }
            }
        }
    private val authorization =
        object : TaskAuthorization {
            override fun allowed(
                actor: TaskActor,
                scope: String,
                permission: String,
            ): Boolean {
                authorizationReads++
                return actor.accommodationId == scope && permission in grants[actor.id]?.permissions.orEmpty()
            }

            override fun access(
                scope: String,
                staffIds: Set<String>,
            ): Map<String, TaskStaffAccess> {
                snapshotReads++
                return grants.filterKeys { it in staffIds }
            }
        }
    private val property =
        object : TaskProperty {
            override fun accommodation(scope: String) = TaskAccommodation(scope, "owner", true)

            override fun room(
                scope: String,
                id: String,
            ) = TaskRoom(id, scope, true, "302")
        }
    private val configuration =
        TaskSlaConfiguration {
            configurationReads++
            TaskSlaPolicy()
        }
    private val access =
        TaskAccess(
            TaskIdentity { actor },
            authorization,
            property,
            TaskReservationAccess { null },
            directory,
            clock,
            configuration,
            mock(TaskSubscription::class.java),
        )
    private val rows = mutableMapOf<String, Task>()
    private val tasks =
        mock(TaskRepository::class.java) { call ->
            when (call.method.name) {
                "save" -> (call.arguments[0] as Task).also { rows[it.id] = it }
                "find" -> rows[call.arguments[1]]?.takeIf { it.accommodationId == call.arguments[0] }
                "list" -> rows.values.filter { it.accommodationId == call.arguments[0] }
                "findAll" -> rows.values.filter { it.accommodationId == call.arguments[0] && it.id in (call.arguments[1] as Set<*>) }
                else -> RETURNS_DEFAULTS.answer(call)
            }
        }
    private val recipients = mutableListOf<Pair<String, Set<String>>>()
    private val notifications =
        mock(TaskNotifications::class.java) { call ->
            if (call.method.name == "enqueue") {
                val ids = (call.arguments[4] as Set<*>).map { requireNotNull(it).toString() }.toSet()
                recipients.add(call.arguments[3].toString() to ids)
                null
            } else {
                RETURNS_DEFAULTS.answer(call)
            }
        }
    private val history = mock(TaskHistory::class.java)
    private val progress = TaskProcessProgress(TaskProcessCapture { _, _, _, _, _, _, _ -> })
    private val broadcast = TaskBroadcast(access, notifications)
    private val issuer =
        RoomTaskIssuer(
            access,
            tasks,
            history,
            broadcast,
            clock,
            configuration,
            progress,
            TaskEscalation(tasks, history, broadcast, progress),
        )
    private val work =
        object : TaskUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun afterCommit(block: () -> Unit) = block()

            override fun afterRollback(block: () -> Unit) = Unit
        }
    private val claim = ClaimTaskService(work, access, tasks, history, broadcast, clock, configuration, progress)

    private fun inspection() = issuer.checkoutInspection("hotel", "room", "stay", "Inspect", "checkout_inspection", null)

    @Test fun `housekeepers retain the broadcast when both roles are eligible`() {
        assertEquals(TaskStatus.BROADCASTED, inspection().status)
        assertEquals(listOf("TASK_AVAILABLE" to setOf("housekeeper")), recipients)
    }

    @Test fun `reception receives the same offer when no eligible housekeeper is on duty`() {
        grants["housekeeper"] = TaskStaffAccess(setOf("housekeeper"), setOf("task.task.read"))
        assertEquals(TaskStatus.BROADCASTED, inspection().status)
        assertEquals(listOf("TASK_AVAILABLE" to setOf("reception")), recipients)
    }

    @Test fun `no staff preserves the immediate escalation`() {
        duty = emptySet()
        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, inspection().status)
        assertEquals("TASK_ESCALATED", recipients.single().first)
    }

    @Test fun `reception can claim an inspection even when a housekeeper is on duty`() {
        val task = inspection()
        assertEquals("reception", claim.execute(TaskCommand("hotel", task.id)).ownerStaffId)
    }

    @Test fun `reception cannot take an already held inspection`() {
        val task = inspection().claim("housekeeper", now, staffRoles = setOf("housekeeper"))
        rows[task.id] = task
        assertThrows(TaskOperationException::class.java) { claim.execute(TaskCommand("hotel", task.id)) }
        assertEquals("housekeeper", rows.getValue(task.id).ownerStaffId)
    }

    @Test fun `reception cannot claim another task kind`() {
        val task = Task.create("manual", "hotel", "room", null, TaskCategory.HOUSE_KEEPING, "Clean", null, "manual", now)
        rows[task.id] = task
        assertThrows(TaskOperationException::class.java) { claim.execute(TaskCommand("hotel", task.id)) }
    }

    @Test fun `reception cannot claim in another hotel`() {
        val task = inspection()
        actor = actor.copy(accommodationId = "another-hotel")
        assertThrows(TaskOperationException::class.java) { claim.execute(TaskCommand("hotel", task.id)) }
    }

    @Test fun `reception receives an offer when housekeeping has no shift`() {
        duty = setOf("reception")
        assertEquals(TaskStatus.BROADCASTED, inspection().status)
        assertEquals(listOf("TASK_AVAILABLE" to setOf("reception")), recipients)
    }

    @Test fun `queued reception offer survives housekeeping starting duty and assigned work stays deliverable`() {
        duty = setOf("reception")
        val task = inspection()
        assertEquals(listOf("TASK_AVAILABLE" to setOf("reception")), recipients)
        duty = setOf("housekeeper", "reception")
        val delivery = ReadTaskNotificationDeliveryPolicyService(work, tasks, access, clock, configuration)

        fun receives(
            staff: String,
            kind: String,
        ) = delivery
            .execute(
                ReadTaskNotificationEligibilityQuery("hotel", task.id, staff, kind),
            ).eligible
        assertTrue(receives("reception", "TASK_AVAILABLE"))
        duty = setOf("reception")
        assertTrue(receives("reception", "TASK_AVAILABLE"))
        claim.execute(TaskCommand("hotel", task.id))
        duty = setOf("housekeeper", "reception")
        assertTrue(receives("reception", "TASK_ASSIGNED"))
        assertTrue(access.eligible(rows.getValue(task.id), "reception"))
    }

    @Test fun `queued reception reminder survives housekeeping starting duty but ends with recipient duty`() {
        duty = setOf("reception")
        val task = inspection().remind(now.plusSeconds(300), TaskSlaPolicy())
        rows[task.id] = task
        broadcast.available(task, TaskSlaPolicy(), reminder = true)
        assertEquals("TASK_REMINDER" to setOf("reception"), recipients.last())
        duty = setOf("housekeeper", "reception")
        val delivery =
            ReadTaskNotificationDeliveryPolicyService(
                work,
                tasks,
                access,
                Clock.fixed(now.plusSeconds(300), ZoneOffset.UTC),
                configuration,
            )
        val query = ReadTaskNotificationEligibilityQuery("hotel", task.id, "reception", "TASK_REMINDER")
        assertTrue(delivery.execute(query).eligible)
        duty = setOf("housekeeper")
        assertFalse(delivery.execute(query).eligible)
    }

    @Test fun `completed work remains deliverable to reception immediately`() {
        val task =
            inspection()
                .claim("housekeeper", now, staffRoles = setOf("housekeeper"))
                .complete("housekeeper", now.plusSeconds(60))
        rows[task.id] = task
        val delivery = ReadTaskNotificationDeliveryPolicyService(work, tasks, access, clock, configuration)

        assertTrue(delivery.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, "reception", "TASK_COMPLETED")).eligible)
        assertFalse(delivery.execute(ReadTaskNotificationEligibilityQuery("hotel", task.id, "housekeeper", "TASK_COMPLETED")).eligible)
    }

    @Test fun `claim permission without read permission cannot execute a claim`() {
        val task = inspection()
        grants["reception"] = TaskStaffAccess(setOf("receptionist"), permissions - "task.task.read")
        assertFalse(access.canClaim(actor, task))
        assertThrows(TaskOperationException::class.java) { claim.execute(TaskCommand("hotel", task.id)) }
    }

    @Test fun `release response reflects the requesting viewer capability`() {
        val task = inspection()
        claim.execute(TaskCommand("hotel", task.id))
        val release = TaskRelease(tasks, history, broadcast, configuration, progress, clock)
        val service = ReleaseTaskService(work, access, tasks, release)
        val result = service.execute(ReleaseTaskCommand("hotel", task.id))
        assertTrue(result.canClaim)
    }

    @Test fun `reception can claim an escalated inspection when starting a later shift`() {
        duty = emptySet()
        val task = inspection()
        duty = setOf("reception")
        assertTrue(access.canClaim(actor, task))
        assertEquals("reception", claim.execute(TaskCommand("hotel", task.id)).ownerStaffId)
        assertFalse(access.canClaim(actor, rows.getValue(task.id)))
    }

    @Test fun `reception completion with evidence unlocks the same checkout charges gate`() {
        val task = inspection()
        claim.execute(TaskCommand("hotel", task.id))
        val adapter =
            TaskBookingInspectionsAdapter(
                mock(CreateCheckoutInspectionTaskUseCase::class.java),
                ReadTaskOutcomesService(work, tasks),
                mock(CancelCheckoutInspectionsUseCase::class.java),
                com.diid.stayflow.task.application.service
                    .ReadCheckoutInspectionsService(work, tasks),
            )
        val checkout =
            BookingCheckout(
                "checkout",
                "hotel",
                "booking",
                CheckoutTrigger.RECEPTION,
                true,
                listOf(task.id),
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                now,
                "reception",
                now,
                now,
            )

        fun progress() = checkout.inspectionProgress(adapter.outcomes("hotel", listOf(task.id)), now)
        assertThrows(BookingFailure::class.java) { progress().recordCharges("reception", now) }
        val complete =
            CompleteTaskService(
                work,
                access,
                tasks,
                history,
                broadcast,
                clock,
                mock(TaskChannels::class.java),
                progress,
                mock(TaskOrders::class.java),
                mock(TaskRooms::class.java),
                mock(TaskHousekeepingConfiguration::class.java),
                issuer,
                mock(TaskStayHousekeeping::class.java),
            )
        assertEquals("completed", complete.execute(CompleteTaskCommand("hotel", task.id)).status)
        assertEquals(now, progress().recordCharges("reception", now).chargesRecordedAt)
        assertEquals("reception", rows.getValue(task.id).ownerStaffId)
    }

    @Test fun `list and detail return the authoritative claim answer to reception`() {
        val task = inspection()
        val activities = mock(TaskActivityRepository::class.java)
        val guests = TaskGuestNames { _, _ -> emptyMap() }
        val feed = ListTasksService(work, access, authorization, tasks, activities, guests, clock)
        val detail = ReadTaskService(work, access, tasks, activities, guests)
        assertTrue(
            feed
                .execute(ListTasksQuery("hotel"))
                .items
                .single()
                .canClaim,
        )
        assertTrue(detail.execute(TaskQuery("hotel", task.id)).canClaim)
        rows[task.id] = task.claim("housekeeper", now, staffRoles = setOf("housekeeper"))
        assertFalse(
            feed
                .execute(ListTasksQuery("hotel"))
                .items
                .single()
                .canClaim,
        )
        assertFalse(detail.execute(TaskQuery("hotel", task.id)).canClaim)
    }

    @Test fun `ordinary task list and detail use the same authoritative decision`() {
        val task = Task.create("ordinary", "hotel", "room", null, TaskCategory.HOUSE_KEEPING, "Clean", "reception", "manual", now)
        rows[task.id] = task
        val activities = mock(TaskActivityRepository::class.java)
        val guests = TaskGuestNames { _, _ -> emptyMap() }
        val feed = ListTasksService(work, access, authorization, tasks, activities, guests, clock)
        val detail = ReadTaskService(work, access, tasks, activities, guests)
        assertFalse(
            feed
                .execute(ListTasksQuery("hotel"))
                .items
                .single()
                .canClaim,
        )
        assertFalse(detail.execute(TaskQuery("hotel", task.id)).canClaim)
        actor = actor.copy(id = "housekeeper")
        assertTrue(
            feed
                .execute(ListTasksQuery("hotel"))
                .items
                .single()
                .canClaim,
        )
        assertTrue(detail.execute(TaskQuery("hotel", task.id)).canClaim)
        duty = emptySet()
        assertFalse(
            feed
                .execute(ListTasksQuery("hotel"))
                .items
                .single()
                .canClaim,
        )
        duty = setOf("housekeeper")
        grants["housekeeper"] = TaskStaffAccess(setOf("housekeeper"), permissions - "task.task.complete")
        assertFalse(
            feed
                .execute(ListTasksQuery("hotel"))
                .items
                .single()
                .canClaim,
        )
    }

    @Test fun `list reads actor facts once regardless of row count`() {
        val feed =
            ListTasksService(
                work,
                access,
                authorization,
                tasks,
                mock(TaskActivityRepository::class.java),
                TaskGuestNames {
                    _,
                    _,
                    ->
                    emptyMap()
                },
                clock,
            )
        for (count in listOf(1, 50, 100)) {
            rows.clear()
            repeat(count) { index ->
                val task =
                    Task.create(
                        "task-$index",
                        "hotel",
                        "room",
                        null,
                        TaskCategory.HOUSE_KEEPING,
                        "Inspect",
                        null,
                        Task.CHECKOUT_INSPECTION_ORIGIN,
                        now,
                    )
                rows[task.id] = task
            }
            authorizationReads = 0
            snapshotReads = 0
            dutyReads = 0
            configurationReads = 0
            val result = feed.execute(ListTasksQuery("hotel", size = 100))
            assertEquals(count, result.items.size)
            assertTrue(result.items.all { it.canClaim })
            assertEquals(2, authorizationReads, "read and claim action authorization")
            assertEquals(1, snapshotReads, "actor roles and permissions")
            assertEquals(1, dutyReads, "on-duty eligibility")
            assertEquals(1, configurationReads, "SLA snapshot")
        }
    }

    @Test fun `dispatch assignment prefers housekeeping but permits reception after housekeeping leaves`() {
        val task = inspection()
        val assign = AssignTaskService(work, access, tasks, history, broadcast, clock, configuration, progress)
        val command = AssignTaskCommand("hotel", task.id, "reception")
        val error = assertThrows(TaskOperationException::class.java) { assign.execute(command) }
        assertEquals("TASK_FORBIDDEN", error.code)
        assertEquals(null, rows.getValue(task.id).ownerStaffId)
        duty = setOf("reception")
        assertEquals("reception", assign.execute(command).ownerStaffId)
    }

    @Test fun `dispatch reassignment prefers housekeeping but permits reception after housekeeping leaves`() {
        val task = inspection().claim("housekeeper", now, staffRoles = setOf("housekeeper"))
        rows[task.id] = task
        val reassign = ReassignTaskService(work, access, tasks, history, broadcast, progress, clock)
        val command = ReassignTaskCommand("hotel", task.id, "reception", "Shift handover")
        val error = assertThrows(TaskOperationException::class.java) { reassign.execute(command) }
        assertEquals("TASK_FORBIDDEN", error.code)
        assertEquals("housekeeper", rows.getValue(task.id).ownerStaffId)
        duty = setOf("reception")
        assertEquals("reception", reassign.execute(command).ownerStaffId)
    }

    @Test fun `eligible dispatch staff follows offer pool and excludes the current holder`() {
        val task = inspection()
        val eligible = ListEligibleTaskStaffService(work, access, tasks)
        val query = TaskQuery("hotel", task.id)
        assertEquals(listOf("housekeeper"), eligible.execute(query).map { it.id })
        // The picker excludes reception, but reception may still self-claim.
        assertEquals("reception", claim.execute(TaskCommand("hotel", task.id)).ownerStaffId)
        assertEquals(listOf("housekeeper"), eligible.execute(query).map { it.id })
        rows[task.id] = task
        duty = setOf("reception")
        assertEquals(listOf("reception"), eligible.execute(query).map { it.id })
        claim.execute(TaskCommand("hotel", task.id))
        assertTrue(eligible.execute(query).isEmpty())
    }
}
