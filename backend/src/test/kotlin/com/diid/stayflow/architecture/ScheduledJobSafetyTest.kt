package com.diid.stayflow.architecture

import com.tngtech.archunit.core.domain.JavaClass
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.scheduling.TaskScheduler
import org.springframework.scheduling.annotation.Scheduled
import java.util.concurrent.ScheduledExecutorService

/**
 * Blue/green runs two backend colors on one database for a while, so every periodic job runs on two instances at once.
 * Each job must say, in this registry, why that is safe. A new `@Scheduled` method, or a new call of `schedule`,
 * `scheduleWithFixedDelay` or `scheduleAtFixedRate` on a [TaskScheduler] or [ScheduledExecutorService], fails this test
 * until its author has read the job, classified it and written the reason.
 *
 * The classification is a statement a reviewer can check against the job's use case; it is not enforced at runtime.
 */
@Tag("architecture")
class ScheduledJobSafetyTest {
    private enum class Safety {
        /** The work is taken by a conditional update or `FOR UPDATE SKIP LOCKED`: one instance wins each item. */
        CLAIM,

        /** The item is row-locked and its due condition is checked again under that lock before it changes. */
        LOCK,

        /** Running twice yields the same state and nothing external is duplicated. */
        IDEMPOTENT,

        /** The job only acts on state held in this instance's memory (open streams), which the other color does not share. */
        PER_INSTANCE,
    }

    private data class Entry(
        val safety: Safety,
        val reason: String,
    )

    @Test
    fun `every scheduled job is classified as safe on two instances`() {
        val found = scheduledJobs()
        val missing = found - registry.keys
        val stale = registry.keys - found
        assertTrue(missing.isEmpty(), "Scheduled jobs missing from the registry (classify them): $missing")
        assertTrue(stale.isEmpty(), "Registry entries without a scheduled job (remove them): $stale")
        assertEquals(registry.keys, found)
    }

    @Test
    fun `every classification carries a reason`() {
        val blank = registry.filterValues { it.reason.isBlank() }.keys
        assertTrue(blank.isEmpty(), "Entries without a reason: $blank")
    }

    private fun scheduledJobs(): Set<String> {
        val annotated =
            classes.flatMap { type ->
                type.methods.filter { it.isAnnotatedWith(Scheduled::class.java) }.map { "${type.simpleName}#${it.name}" }
            }
        val timers =
            classes.flatMap { type ->
                type.methodCallsFromSelf
                    .filter { call -> SCHEDULERS.any { call.targetOwner.isAssignableTo(it) } && call.name in SCHEDULING_METHODS }
                    .map { "${type.simpleName}#${it.name}" }
            }
        return (annotated + timers).toSet()
    }

    private companion object {
        const val ROOT = "com.diid.stayflow"
        val SCHEDULERS = listOf(TaskScheduler::class.java, ScheduledExecutorService::class.java)
        val SCHEDULING_METHODS = setOf("schedule", "scheduleWithFixedDelay", "scheduleAtFixedRate")

        val classes: List<JavaClass> =
            ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages(ROOT)
                .toList()
                .also { check(it.isNotEmpty()) { "No production classes imported" } }

        val registry: Map<String, Entry> =
            mapOf(
                "GuestIdentityPurgeScheduler#run" to
                    Entry(
                        Safety.CLAIM,
                        "Due identities are taken with FOR UPDATE SKIP LOCKED; a locked one is skipped by the other color.",
                    ),
                "NavigationHistoryPurgeScheduler#run" to
                    Entry(
                        Safety.CLAIM,
                        "Old navigation runs are taken with FOR UPDATE SKIP LOCKED; the other color skips them, and the remaining deletes are idempotent.",
                    ),
                "CheckinHandoffHeartbeat#pulse" to
                    Entry(Safety.PER_INSTANCE, "Pings only the check-in handoff streams open on this instance."),
                "DebtDueReminderScheduler#remind" to
                    Entry(
                        Safety.CLAIM,
                        "claimReminder is a conditional update; only the instance that changes the row sends the reminder.",
                    ),
                "NotificationSchedules#dispatch" to
                    Entry(Safety.CLAIM, "Due push deliveries are locked and claimed before the FCM call; the loser sees them claimed."),
                "NotificationSchedules#heartbeat" to
                    Entry(Safety.PER_INSTANCE, "Pings only the notification streams open on this instance."),
                "GuestWebPushSchedules#dispatch" to
                    Entry(Safety.CLAIM, "A delivery is read with FOR UPDATE SKIP LOCKED under the device lock before the send."),
                "TaskDeadlineScheduler#run" to
                    Entry(Safety.LOCK, "Each task is row-locked and its deadline re-checked; the cursor in memory only affects fairness."),
                "TaskHolderShiftScheduler#run" to
                    Entry(Safety.LOCK, "Each task is row-locked and its holder re-checked; the cursor in memory only affects fairness."),
                "SubscriptionExpiryReminderScheduler#remind" to
                    Entry(Safety.CLAIM, "The reminder is claimed by a conditional update of expiry_reminded_for before it is sent."),
                "WorkShiftExpiryScheduler#expire" to
                    Entry(Safety.LOCK, "Profile and shift rows are locked and the expiry re-checked before the shift ends."),
                "CheckoutDraftScheduler#run" to
                    Entry(Safety.CLAIM, "Both draft queues pick one job with FOR UPDATE SKIP LOCKED inside its own transaction."),
                "EinvoiceReconcileScheduler#run" to
                    Entry(
                        Safety.CLAIM,
                        "A stale ISSUING invoice is row-locked and re-checked; a due PROCESSING one is leased by a conditional update.",
                    ),
                "AbandonedGuestServiceRequestScheduler#run" to
                    Entry(
                        Safety.LOCK,
                        "Each case is decided again under its case lock in its own transaction; a recorded abort is not repeated.",
                    ),
                "ReservationCheckoutScheduler#run" to
                    Entry(Safety.LOCK, "Each stay is read under the reservation lock and re-checked; checkoutFinalizedAt ends repeats."),
                "ReservationActivationScheduler#run" to
                    Entry(Safety.LOCK, "Room and reservation are locked in the registration order and needsOccupancy is re-checked."),
                "BookingJobsScheduler#run" to
                    Entry(Safety.LOCK, "Hold expiry, no-show and stayover housekeeping lock the booking and re-check its due condition."),
                "CommunicationRuntimeSchedules#voice" to
                    Entry(Safety.LOCK, "The channel is row-locked, sessions re-evaluated, and removing an absent participant is a no-op."),
                "CommunicationStreamHeartbeatScheduler#heartbeat" to
                    Entry(Safety.PER_INSTANCE, "Pings only the communication streams open on this instance."),
                "MetricsSnapshotScheduler#run" to
                    Entry(
                        Safety.IDEMPOTENT,
                        "Read-only: each color runs bounded count queries into its own memory and writes nothing, so two colors need no lock.",
                    ),
                "ProcessEventDispatchTrigger#schedule" to
                    Entry(
                        Safety.CLAIM,
                        "Due events are taken with FOR UPDATE SKIP LOCKED and claimed by a backoff; DiFlow dedupes by event ID.",
                    ),
            )
    }
}
