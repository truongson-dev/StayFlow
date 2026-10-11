package com.diid.stayflow.notification.adapter.inbound.web.mapper
import com.diid.stayflow.notification.adapter.inbound.web.response.PushDeviceResponse
import com.diid.stayflow.notification.application.result.PushDeviceResult

class RuntimeWebMapper {
    fun device(result: PushDeviceResult) = PushDeviceResponse(result.id, result.deviceId, result.active, result.language)
}
