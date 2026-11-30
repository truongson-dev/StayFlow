package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.outbound.metrics.MicrometerBookingStayCounter
import com.diid.stayflow.booking.application.port.outbound.BookingStayCounter
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class BookingMetricsConfiguration {
    @Bean fun bookingStayCounter(metrics: OperationalMetrics): BookingStayCounter = MicrometerBookingStayCounter(metrics)
}
