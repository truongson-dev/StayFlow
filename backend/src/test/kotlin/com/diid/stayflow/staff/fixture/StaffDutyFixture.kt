package com.diid.stayflow.staff.fixture

import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post

/** Operational test actors explicitly enter duty after authenticating; login itself never creates duty. */
fun startFixtureDuty(
    mvc: MockMvc,
    json: ObjectMapper,
    token: String,
) {
    val identityResponse = mvc.perform(get("/api/authentication/me").header("Authorization", "Bearer $token")).andReturn().response
    assertEquals(200, identityResponse.status, "Fixture identity must be authenticated")
    val identity = json.readTree(identityResponse.contentAsString)
    if (identity["type"].asText() != "STAFF" || identity["roleCodes"].any { it.asText() == "manager" }) return
    val path = "/api/staff/accommodations/${identity["accommodationId"].asText()}/work-shifts/current"
    val current = mvc.perform(get(path).header("Authorization", "Bearer $token")).andReturn().response
    assertEquals(200, current.status, "Fixture duty read must succeed")
    if (!json.readTree(current.contentAsString)["shift"].isNull) return
    val started =
        mvc
            .perform(
                post("$path/start")
                    .header("Authorization", "Bearer $token")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsBytes(mapOf("durationHours" to 4))),
            ).andReturn()
            .response
    assertEquals(200, started.status, "Fixture duty start must succeed")
}
