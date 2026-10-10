package com.diid.stayflow.task.adapter.inbound.web

import com.diid.stayflow.task.adapter.inbound.web.mapper.response
import com.diid.stayflow.task.adapter.inbound.web.request.AssignTaskRequest
import com.diid.stayflow.task.adapter.inbound.web.request.CreateTaskRequest
import com.diid.stayflow.task.adapter.inbound.web.request.TaskDeferralRequest
import com.diid.stayflow.task.adapter.inbound.web.response.TaskActivityResponse
import com.diid.stayflow.task.adapter.inbound.web.response.TaskAttachmentResponse
import com.diid.stayflow.task.adapter.inbound.web.response.TaskPageResponse
import com.diid.stayflow.task.adapter.inbound.web.response.TaskResponse
import com.diid.stayflow.task.adapter.inbound.web.response.TaskStaffResponse
import com.diid.stayflow.task.application.command.AssignTaskCommand
import com.diid.stayflow.task.application.command.ChangeTaskDeferralCommand
import com.diid.stayflow.task.application.command.CloseGuestRequestCommand
import com.diid.stayflow.task.application.command.CompleteTaskCommand
import com.diid.stayflow.task.application.command.CreateTaskCommand
import com.diid.stayflow.task.application.command.EditInternalTaskCommand
import com.diid.stayflow.task.application.command.ReassignTaskCommand
import com.diid.stayflow.task.application.command.ReleaseHeldTasksCommand
import com.diid.stayflow.task.application.command.ReleaseTaskCommand
import com.diid.stayflow.task.application.command.TaskCommand
import com.diid.stayflow.task.application.command.TaskEditFile
import com.diid.stayflow.task.application.command.UploadTaskAttachmentCommand
import com.diid.stayflow.task.application.port.inbound.AssignTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CancelTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ChangeTaskDeferralUseCase
import com.diid.stayflow.task.application.port.inbound.ClaimTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CloseGuestRequestUseCase
import com.diid.stayflow.task.application.port.inbound.CompleteTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CreateTaskUseCase
import com.diid.stayflow.task.application.port.inbound.DeleteInternalTaskUseCase
import com.diid.stayflow.task.application.port.inbound.DownloadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.inbound.EditInternalTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ListEligibleTaskStaffUseCase
import com.diid.stayflow.task.application.port.inbound.ListTaskActivitiesUseCase
import com.diid.stayflow.task.application.port.inbound.ListTaskAttachmentsUseCase
import com.diid.stayflow.task.application.port.inbound.ListTasksUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOfferUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ReassignTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ReleaseHeldTasksUseCase
import com.diid.stayflow.task.application.port.inbound.ReleaseTaskUseCase
import com.diid.stayflow.task.application.port.inbound.SeeTaskCompletionUseCase
import com.diid.stayflow.task.application.port.inbound.UploadTaskAttachmentUseCase
import com.diid.stayflow.task.application.query.ListTasksQuery
import com.diid.stayflow.task.application.query.TaskActivityQuery
import com.diid.stayflow.task.application.query.TaskAttachmentQuery
import com.diid.stayflow.task.application.query.TaskQuery
import org.springframework.core.io.Resource
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.CacheControl
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import java.time.Instant

@RestController
@RequestMapping("/api/task/accommodations/{accommodationId}/tasks")
class TaskController(
    private val edit: EditInternalTaskUseCase,
    private val delete: DeleteInternalTaskUseCase,
    private val attachment: ReadTaskAttachmentUseCase,
    private val create: CreateTaskUseCase,
    private val claim: ClaimTaskUseCase,
    private val assign: AssignTaskUseCase,
    private val cancel: CancelTaskUseCase,
    private val completionSeen: SeeTaskCompletionUseCase,
    private val complete: CompleteTaskUseCase,
    private val read: ReadTaskUseCase,
    private val offer: ReadTaskOfferUseCase,
    private val list: ListTasksUseCase,
    private val eligible: ListEligibleTaskStaffUseCase,
    private val activities: ListTaskActivitiesUseCase,
    private val upload: UploadTaskAttachmentUseCase,
    private val attachments: ListTaskAttachmentsUseCase,
    private val download: DownloadTaskAttachmentUseCase,
    private val release: ReleaseTaskUseCase,
    private val reassign: ReassignTaskUseCase,
    private val releaseHeld: ReleaseHeldTasksUseCase,
    private val close: CloseGuestRequestUseCase,
    private val deferral: ChangeTaskDeferralUseCase,
) {
    @PutMapping("/{id}/deferral")
    fun defer(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: TaskDeferralRequest,
    ) = deferral
        .execute(
            ChangeTaskDeferralCommand(accommodationId, id, request.until, request.expectedUpdatedAt, request.reason),
        ).response()

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateTaskRequest,
    ) = create
        .execute(
            CreateTaskCommand(
                accommodationId,
                request.category,
                request.content,
                request.roomId,
                request.caseId,
            ),
        ).response()

    @PutMapping("/{id}", consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    fun edit(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestParam content: String,
        @RequestParam expectedUpdatedAt: java.time.Instant,
        @RequestParam(required = false) retainedAttachmentIds: List<String>?,
        @RequestPart(required = false) files: List<MultipartFile>?,
    ): TaskResponse {
        val streams = mutableListOf<java.io.InputStream>()
        try {
            val inputs =
                files.orEmpty().map { file ->
                    TaskEditFile(file.originalFilename, file.contentType.orEmpty(), file.inputStream.also(streams::add))
                }
            return edit
                .execute(
                    EditInternalTaskCommand(
                        accommodationId,
                        id,
                        content,
                        expectedUpdatedAt,
                        retainedAttachmentIds.orEmpty().toSet(),
                        inputs,
                    ),
                ).response()
        } finally {
            streams.forEach { it.close() }
        }
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun delete(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = delete.execute(TaskCommand(accommodationId, id))

    @GetMapping("/{id}/attachments/{attachmentId}")
    fun attachment(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @PathVariable attachmentId: String,
    ) = attachment.execute(TaskAttachmentQuery(accommodationId, id, attachmentId)).response()

    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "50") size: Int,
        @RequestParam(required = false) search: String?,
        @RequestParam(required = false) source: String?,
        @RequestParam(required = false) status: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) createdFrom: Instant?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) createdUntil: Instant?,
        @RequestParam(required = false) statuses: Set<String>?,
        @RequestParam(required = false) category: String?,
        @RequestParam(required = false) ownerStaffId: String?,
        @RequestParam(required = false) roomId: String?,
        @RequestParam(required = false) overdue: Boolean?,
        @RequestParam(required = false) sort: String?,
    ): TaskPageResponse<TaskResponse> {
        val result =
            list.execute(
                ListTasksQuery(
                    accommodationId,
                    page,
                    size,
                    search,
                    source,
                    status,
                    createdFrom,
                    createdUntil,
                    statuses,
                    category,
                    ownerStaffId,
                    roomId,
                    overdue,
                    sort,
                ),
            )
        return TaskPageResponse(result.items.map { it.response() }, result.page, result.size, result.hasNext)
    }

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = read.execute(TaskQuery(accommodationId, id)).response()

    /** How the task's offer ended, for staff of its pool who can no longer read the task itself. */
    @GetMapping("/{id}/offer")
    fun offer(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = offer.execute(TaskQuery(accommodationId, id)).response()

    @PostMapping("/{id}/claim")
    fun claim(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = claim.execute(TaskCommand(accommodationId, id)).response()

    @PostMapping("/{id}/assign")
    fun assign(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: AssignTaskRequest,
    ) = assign.execute(AssignTaskCommand(accommodationId, id, request.staffId)).response()

    /** The guest saw their completed request is done; repeating it is the same success. */
    @PostMapping("/{id}/completion-seen")
    fun completionSeen(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = completionSeen.execute(TaskCommand(accommodationId, id)).response()

    @PostMapping("/{id}/cancel")
    fun cancel(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = cancel.execute(TaskCommand(accommodationId, id)).response()

    /**
     * Reception or a manager closes a guest request it will not serve, held or not; [reason] (up to 500 characters) is
     * required and, like every hand-back, a query parameter for the same reason as complete.
     */
    @PostMapping("/{id}/close")
    fun close(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestParam(required = false) reason: String?,
    ) = close.execute(CloseGuestRequestCommand(accommodationId, id, reason)).response()

    /**
     * [cashCollected] answers whether the guest paid the housekeeper for a cash order; [note] is the housekeeper's
     * optional remark (up to 500 characters). They are query parameters because the body stays unread: Android's
     * expo/fetch sends a one-byte body without a content type on a body-less POST.
     */
    @PostMapping("/{id}/complete")
    fun complete(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestParam(required = false) cashCollected: Boolean?,
        @RequestParam(required = false) note: String?,
        @RequestParam(required = false) inspectionPassed: Boolean?,
    ) = complete.execute(CompleteTaskCommand(accommodationId, id, cashCollected, note, inspectionPassed)).response()

    /**
     * The holder gives the task back, or reception takes it back. [reason] (up to 500 characters) is optional for the
     * holder and required from reception; like every hand-back it is a query parameter for the same reason as complete.
     */
    @PostMapping("/{id}/release")
    fun release(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestParam(required = false) reason: String?,
    ) = release.execute(ReleaseTaskCommand(accommodationId, id, reason)).response()

    /** Reception hands a held task to another eligible staff member; [reason] is required. */
    @PostMapping("/{id}/reassign")
    fun reassign(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestParam staffId: String,
        @RequestParam(required = false) reason: String?,
    ) = reassign.execute(ReassignTaskCommand(accommodationId, id, staffId, reason)).response()

    /** Releases every task the caller still holds; the list is empty when they hold none. */
    @PostMapping("/release-held")
    fun releaseHeld(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) reason: String?,
    ) = releaseHeld.execute(ReleaseHeldTasksCommand(accommodationId, reason)).map { it.response() }

    @GetMapping("/{id}/eligible-staff")
    fun eligible(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = eligible.execute(TaskQuery(accommodationId, id)).map { TaskStaffResponse(it.id, it.name) }

    @GetMapping("/{id}/activities")
    fun activities(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "50") size: Int,
    ): TaskPageResponse<TaskActivityResponse> {
        val result = activities.execute(TaskActivityQuery(accommodationId, id, page, size))
        return TaskPageResponse(result.items.map { it.response() }, result.page, result.size, result.hasNext)
    }

    @PostMapping("/{id}/attachments", consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    @ResponseStatus(HttpStatus.CREATED)
    fun upload(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestParam purpose: String,
        @RequestPart file: MultipartFile,
    ): TaskAttachmentResponse =
        file.inputStream.use {
            upload
                .execute(
                    UploadTaskAttachmentCommand(accommodationId, id, purpose, file.originalFilename, file.contentType.orEmpty(), it),
                ).response()
        }

    @GetMapping("/{id}/attachments")
    fun attachments(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = attachments.execute(TaskQuery(accommodationId, id)).map { it.response() }

    @GetMapping("/{id}/attachments/{attachmentId}/content")
    fun download(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @PathVariable attachmentId: String,
    ): ResponseEntity<Resource> {
        val media = download.execute(TaskAttachmentQuery(accommodationId, id, attachmentId))
        return ResponseEntity
            .ok()
            .cacheControl(
                CacheControl.noStore(),
            ).contentType(
                MediaType.parseMediaType(media.attachment.mediaType),
            ).header("X-Content-Type-Options", "nosniff")
            .header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition
                    .attachment()
                    .filename(media.attachment.filename ?: media.attachment.id, Charsets.UTF_8)
                    .build()
                    .toString(),
            ).body(TaskMediaResource(media))
    }
}
