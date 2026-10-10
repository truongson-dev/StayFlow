package com.diid.stayflow.notification.application.port.inbound
import com.diid.stayflow.notification.application.command.CancelTaskNotificationsCommand
import com.diid.stayflow.notification.application.command.EnqueueStaffNotificationCommand
import com.diid.stayflow.notification.application.command.RegisterPushDeviceCommand
import com.diid.stayflow.notification.application.command.RelocateTaskNotificationsCommand
import com.diid.stayflow.notification.application.command.RevokePushDeviceCommand
import com.diid.stayflow.notification.application.result.PushDeviceResult

fun interface RegisterPushDeviceUseCase {
    fun execute(command: RegisterPushDeviceCommand): PushDeviceResult
}

fun interface RevokePushDeviceUseCase {
    fun execute(command: RevokePushDeviceCommand)
}

fun interface EnqueueStaffNotificationUseCase {
    fun execute(command: EnqueueStaffNotificationCommand)
}

fun interface CancelTaskNotificationsUseCase {
    fun execute(command: CancelTaskNotificationsCommand)
}

/** Internal Task contract for a room move; joins the caller's transaction. */
fun interface RelocateTaskNotificationsUseCase {
    fun execute(command: RelocateTaskNotificationsCommand)
}

fun interface DispatchPushNotificationsUseCase {
    fun execute()
}
