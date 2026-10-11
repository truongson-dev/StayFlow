package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.result.BusinessDayResult
import com.diid.stayflow.finance.domain.model.BusinessDay

internal fun BusinessDay.result() = BusinessDayResult(id, accommodationId, date, openedAt, closedAt, closedBy?.type, closedBy?.id, note)
