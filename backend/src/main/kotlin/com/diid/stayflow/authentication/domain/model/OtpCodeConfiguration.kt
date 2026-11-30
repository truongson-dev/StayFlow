package com.diid.stayflow.authentication.domain.model

/** Generation and delivery choice; expiry, attempts and single-use challenge rules still apply. */
data class OtpCodeConfiguration(
    val type: OtpCodeType = OtpCodeType.RAND,
    val fixedCode: String? = null,
) {
    init {
        when (type) {
            OtpCodeType.RAND -> require(fixedCode == null) { "Random OTP must not configure a fixed code" }
            OtpCodeType.FIXED -> require(fixedCode?.matches(Regex("[0-9]{6}")) == true) { "Fixed OTP must be six ASCII digits" }
        }
    }
}
