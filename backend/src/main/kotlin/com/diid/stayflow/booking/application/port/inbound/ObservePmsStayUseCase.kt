package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.ObservePmsStayCommand

fun interface ObservePmsStayUseCase {
    fun execute(command: ObservePmsStayCommand): Boolean
}
