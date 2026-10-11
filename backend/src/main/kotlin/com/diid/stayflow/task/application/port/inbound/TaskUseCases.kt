package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.AssignTaskCommand
import com.diid.stayflow.task.application.command.CloseGuestRequestCommand
import com.diid.stayflow.task.application.command.CompleteTaskCommand
import com.diid.stayflow.task.application.command.CreateCheckoutTaskCommand
import com.diid.stayflow.task.application.command.CreateTaskCommand
import com.diid.stayflow.task.application.command.EditInternalTaskCommand
import com.diid.stayflow.task.application.command.ReassignTaskCommand
import com.diid.stayflow.task.application.command.ReleaseHeldTasksCommand
import com.diid.stayflow.task.application.command.ReleaseTaskCommand
import com.diid.stayflow.task.application.command.TaskCommand
import com.diid.stayflow.task.application.command.UploadTaskAttachmentCommand
import com.diid.stayflow.task.application.query.ListTasksQuery
import com.diid.stayflow.task.application.query.TaskActivityQuery
import com.diid.stayflow.task.application.query.TaskAttachmentQuery
import com.diid.stayflow.task.application.query.TaskQuery
import com.diid.stayflow.task.application.result.TaskActivityResult
import com.diid.stayflow.task.application.result.TaskAttachmentResult
import com.diid.stayflow.task.application.result.TaskMediaResult
import com.diid.stayflow.task.application.result.TaskOfferResult
import com.diid.stayflow.task.application.result.TaskPage
import com.diid.stayflow.task.application.result.TaskResult
import com.diid.stayflow.task.application.result.TaskStaffResult

fun interface CreateTaskUseCase {
    fun execute(command: CreateTaskCommand): TaskResult
}

fun interface ClaimTaskUseCase {
    fun execute(command: TaskCommand): TaskResult
}

fun interface AssignTaskUseCase {
    fun execute(command: AssignTaskCommand): TaskResult
}

fun interface ReleaseTaskUseCase {
    fun execute(command: ReleaseTaskCommand): TaskResult
}

fun interface ReassignTaskUseCase {
    fun execute(command: ReassignTaskCommand): TaskResult
}

fun interface ReleaseHeldTasksUseCase {
    fun execute(command: ReleaseHeldTasksCommand): List<TaskResult>
}

fun interface CancelTaskUseCase {
    fun execute(command: TaskCommand): TaskResult
}

/**
 * The guest saw that their own completed request is done. Nothing of the task changes and nothing is stored, so seeing
 * it again is the same fact reported again.
 */
fun interface SeeTaskCompletionUseCase {
    fun execute(command: TaskCommand): TaskResult
}

/** Reception or a manager closes an open guest request with a reason, held or not (REQ-02). */
fun interface CloseGuestRequestUseCase {
    fun execute(command: CloseGuestRequestCommand): TaskResult
}

fun interface CompleteTaskUseCase {
    fun execute(command: CompleteTaskCommand): TaskResult
}

fun interface CreateCheckoutTaskUseCase {
    fun execute(command: CreateCheckoutTaskCommand): TaskResult
}

fun interface ReadTaskUseCase {
    fun execute(query: TaskQuery): TaskResult
}

/** How an offer of the task ended; for its pool as well as for everyone who reads the task. */
fun interface ReadTaskOfferUseCase {
    fun execute(query: TaskQuery): TaskOfferResult
}

fun interface ListTasksUseCase {
    fun execute(query: ListTasksQuery): TaskPage<TaskResult>
}

fun interface ListEligibleTaskStaffUseCase {
    fun execute(query: TaskQuery): List<TaskStaffResult>
}

fun interface ListTaskActivitiesUseCase {
    fun execute(query: TaskActivityQuery): TaskPage<TaskActivityResult>
}

fun interface UploadTaskAttachmentUseCase {
    fun execute(command: UploadTaskAttachmentCommand): TaskAttachmentResult
}

fun interface ListTaskAttachmentsUseCase {
    fun execute(query: TaskQuery): List<TaskAttachmentResult>
}

fun interface ReadTaskAttachmentUseCase {
    fun execute(query: TaskAttachmentQuery): TaskAttachmentResult
}

fun interface DownloadTaskAttachmentUseCase {
    fun execute(query: TaskAttachmentQuery): TaskMediaResult
}

fun interface ProcessTaskDeadlinesUseCase {
    fun execute(): Int
}

/** Warns holders whose shift ends soon and releases the tasks of holders whose shift has ended. */
fun interface ProcessTaskHoldersUseCase {
    fun execute(): Int
}

fun interface EditInternalTaskUseCase {
    fun execute(command: EditInternalTaskCommand): TaskResult
}

fun interface DeleteInternalTaskUseCase {
    fun execute(command: TaskCommand)
}
