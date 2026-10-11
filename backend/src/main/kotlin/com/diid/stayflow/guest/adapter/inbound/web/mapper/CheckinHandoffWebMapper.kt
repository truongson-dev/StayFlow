package com.diid.stayflow.guest.adapter.inbound.web.mapper

import com.diid.stayflow.guest.adapter.inbound.web.response.CheckinHandoffResponse
import com.diid.stayflow.guest.application.result.CheckinHandoffResult

internal fun CheckinHandoffResult.checkinHandoffResponse() = CheckinHandoffResponse(id, accommodationId, groupId, code, createdAt)
