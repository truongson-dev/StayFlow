package com.diid.stayflow.shared.testing

import com.diid.stayflow.authentication.adapter.inbound.web.security.AdminNetworkMarker
import com.diid.stayflow.authentication.adapter.inbound.web.security.GuestDeviceCookiePolicy
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean

/**
 * Security-chain inputs for MVC slices: these tests exercise Bearer HTTP boundaries, not a guest database or the admin
 * network, so the marker admits every request.
 */
@TestConfiguration(proxyBeanMethods = false)
class GuestDeviceCookieTestAdapters {
    @Bean fun guestDeviceCookiePolicy() = GuestDeviceCookiePolicy("https://guest.example.test")

    @Bean fun adminNetworkMarker() = AdminNetworkMarker.unenforced()

    @Bean fun authenticateGuestDeviceSession() = AuthenticateGuestDeviceSessionUseCase { throw IdentityAuthenticationException() }
}
