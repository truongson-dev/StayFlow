package com.diid.stayflow.support.application.service.mapper

import com.diid.stayflow.support.application.result.SupportAttachmentResult
import com.diid.stayflow.support.domain.model.SupportAttachment

fun SupportAttachment.toResult() = SupportAttachmentResult(id, ticketId, messageId, originalFilename, contentType, sizeBytes, createdAt)
