package com.diid.stayflow

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication(proxyBeanMethods = false)
class StayFlowApplication

fun main(args: Array<String>) {
    runApplication<StayFlowApplication>(*args)
}
