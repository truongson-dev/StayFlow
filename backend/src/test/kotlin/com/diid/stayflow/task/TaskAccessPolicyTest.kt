package com.diid.stayflow.task

import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskAccommodation
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskReservation
import com.diid.stayflow.task.domain.model.TaskRoom
import com.diid.stayflow.task.domain.model.TaskStaffAccess
import com.diid.stayflow.task.domain.service.TaskAccessPolicy
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class TaskAccessPolicyTest {
    private val policy = TaskAccessPolicy()
    private val now = Instant.parse("2026-09-07T00:00:00Z")
    private val staff = TaskActor("STAFF", "staff", "hotel")
    private val guest = TaskActor("GUEST", "stay", "hotel")
    private val hotel = TaskAccommodation("hotel", "owner", true)
    private val task =
        Task
            .create(
                "task",
                "hotel",
                "room",
                "stay",
                TaskCategory.HOUSE_KEEPING,
                "Clean",
                null,
                "manual",
                now,
            ).claim("staff", now, staffRoles = setOf("housekeeper"))

    @Test fun `staff reads require active membership and pool eligibility still needs its role grant`() {
        policy.requireActor(staff, "hotel", hotel, true)
        assertThrows(TaskFailure::class.java) { policy.requireActor(staff, "hotel", hotel, false) }
        assertThrows(TaskFailure::class.java) { policy.requireActor(staff.copy(accommodationId = "other"), "hotel", hotel, true) }
        assertFalse(policy.eligible(TaskStaffAccess(setOf("housekeeper"), emptySet()), "housekeeper", "task.task.claim"))
        assertTrue(policy.eligible(TaskStaffAccess(setOf("housekeeper"), setOf("task.task.claim")), "housekeeper", "task.task.claim"))
    }

    @Test fun `guest reservation room scope and expiry govern access`() {
        val stay = TaskReservation("room", now.plusSeconds(1))
        policy.requireGuestReservation(guest, "hotel", stay, TaskRoom("room", "hotel", true, "101"), now)
        assertThrows(
            TaskFailure::class.java,
        ) { policy.requireGuestReservation(guest, "hotel", stay, TaskRoom("room", "other", true, "101"), now) }
        assertThrows(TaskFailure::class.java) {
            policy.requireGuestReservation(guest, "hotel", stay, TaskRoom("room", "hotel", true, "101"), stay.expiresAt)
        }
        assertThrows(TaskFailure::class.java) { policy.requireGuestTask(guest.copy(id = "other-stay"), task) }
    }

    @Test fun `task ownership and monitoring do not allow unrelated staff evidence or uploads`() {
        policy.requireEvidence(staff, task, false, false)
        assertThrows(TaskFailure::class.java) { policy.requireEvidence(staff.copy(id = "other"), task, false, true) }
        policy.requireEvidence(staff.copy(id = "reception"), task, true, true)
        assertThrows(TaskFailure::class.java) { policy.requireAttachment(staff.copy(id = "other"), task, "evidence") }
        assertThrows(TaskFailure::class.java) { policy.requireAttachment(staff, task.complete("staff", now), "evidence") }
        assertThrows(TaskFailure::class.java) { policy.requireRead(staff.copy(id = "other"), task, false, true, true) }
    }

    @Test fun `staff of the pool read how an offer ended but not the task, others and guests read neither`() {
        val other = staff.copy(id = "other")
        assertThrows(TaskFailure::class.java) { policy.requireRead(other, task, false, true, true) }
        policy.requireOfferOutcome(other, task, monitor = false, offered = true, allowed = true)
        policy.requireOfferOutcome(other, task, monitor = true, offered = false, allowed = true)
        policy.requireOfferOutcome(staff, task, monitor = false, offered = false, allowed = true)
        assertThrows(TaskFailure::class.java) { policy.requireOfferOutcome(other, task, monitor = false, offered = false, allowed = true) }
        assertThrows(TaskFailure::class.java) { policy.requireOfferOutcome(other, task, monitor = false, offered = true, allowed = false) }
        assertThrows(TaskFailure::class.java) { policy.requireOfferOutcome(guest, task, monitor = true, offered = true, allowed = true) }
    }

    @Test fun `internal checkout permits suspended cleanup without weakening authoring or scope`() {
        val suspended = hotel.copy(active = false)
        val room = TaskRoom("room", "hotel", false, "101")
        policy.requireCheckoutRoom("hotel", suspended, room)
        assertFalse(policy.poolAvailable(suspended))
        assertThrows(TaskFailure::class.java) { policy.requireActive(suspended) }
        assertThrows(TaskFailure::class.java) { policy.requireRoom("hotel", room) }
        assertThrows(TaskFailure::class.java) { policy.requireCheckoutRoom("other", suspended, room) }
        assertThrows(TaskFailure::class.java) { policy.requireCheckoutRoom("hotel", null, room) }
        assertThrows(TaskFailure::class.java) { policy.requireCheckoutRoom("hotel", hotel, null) }
    }

    @Test fun `accountant and storekeeper membership never grants task pool monitoring or authoring`() {
        for (role in listOf("accountant", "storekeeper")) {
            policy.requireActor(staff, "hotel", hotel, true)
            // Even a stray claim grant cannot place them in a category or escalation pool.
            val access = TaskStaffAccess(setOf(role), setOf("task.task.claim", "task.task.assign"))
            assertTrue(policy.eligibleCategories(access).isEmpty())
            assertFalse(TaskCategory.entries.any { policy.eligible(access, it.requiredRole, "task.task.claim") })
            assertFalse(policy.eligible(access, "receptionist", "task.task.assign"))
            assertFalse(policy.dispatches(access))
            assertFalse(policy.canMonitor(staff, setOf(role)))
            assertThrows(TaskFailure::class.java) { policy.requireReceptionist(staff, setOf(role), true) }
        }
    }

    @Test fun `receptionists and managers with the assign grant dispatch held tasks, nobody else does`() {
        policy.requireDispatcher(staff, setOf("receptionist"), true)
        policy.requireDispatcher(staff, setOf("manager"), true)
        assertThrows(TaskFailure::class.java) { policy.requireDispatcher(staff, setOf("manager"), false) }
        for (role in listOf("housekeeper", "accountant", "storekeeper")) {
            assertThrows(TaskFailure::class.java) { policy.requireDispatcher(staff, setOf(role), true) }
        }
        assertThrows(TaskFailure::class.java) { policy.requireDispatcher(TaskActor("OWNER", "owner", null), emptySet(), true) }
        assertThrows(TaskFailure::class.java) { policy.requireDispatcher(guest, setOf("receptionist"), true) }
    }

    @Test fun `the staff told a task waits for dispatch are exactly those allowed to dispatch it`() {
        assertTrue(policy.dispatches(TaskStaffAccess(setOf("receptionist"), setOf("task.task.assign"))))
        assertTrue(policy.dispatches(TaskStaffAccess(setOf("manager"), setOf("task.task.assign"))))
        assertFalse(policy.dispatches(TaskStaffAccess(setOf("manager"), setOf("task.task.read"))))
        assertFalse(policy.dispatches(TaskStaffAccess(setOf("housekeeper"), setOf("task.task.assign"))))
        assertFalse(policy.dispatches(null))
    }
}
