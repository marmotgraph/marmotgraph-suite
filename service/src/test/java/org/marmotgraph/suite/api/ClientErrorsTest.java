package org.marmotgraph.suite.api;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.marmotgraph.sdk.MarmotGraphApiException;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.UserInfo;
import org.marmotgraph.sdk.resources.UsersResource;
import org.marmotgraph.suite.auth.AuthenticatedClientResolver;
import org.marmotgraph.suite.configuration.ArgumentResolvers;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(ClientErrorsTest.TestConfig.class)
class ClientErrorsTest {

    @EnableWebMvc
    @Import({ClientErrors.class, ApiExceptionHandler.class, AuthenticatedClientResolver.class, ArgumentResolvers.class})
    static class TestConfig {
        @Bean
        MarmotGraphClient marmotGraphClient() {
            return Mockito.mock(MarmotGraphClient.class);
        }
    }

    private static final String REPORT = """
            {"source": "render", "message": "t is undefined", "stack": "TypeError\\n    at Sye (index.js:600:12)", "url": "/admin/tenants", "commit": "b0b6cbe"}""";

    @Autowired
    private MarmotGraphClient client;

    private UsersResource usersResource;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp(@Autowired WebApplicationContext context) {
        Mockito.reset(client);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        usersResource = Mockito.mock(UsersResource.class);
        when(client.withToken(Mockito.anyString())).thenReturn(userClient);
        when(userClient.users()).thenReturn(usersResource);
        when(usersResource.me()).thenReturn(new UserInfo("jdoe", "Jane Doe", "jane@example.org", "Jane", "Doe", "123"));
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void reportsAreLoggedWithAnId() throws Exception {
        mockMvc.perform(post("/client-errors").header(HttpHeaders.AUTHORIZATION, "Bearer reportingToken")
                        .contentType(MediaType.APPLICATION_JSON).content(REPORT))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").isString());
        verify(usersResource).me();
    }

    @Test
    void reportsRequireAToken() throws Exception {
        mockMvc.perform(post("/client-errors").contentType(MediaType.APPLICATION_JSON).content(REPORT))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void reportsOfUsersRejectedByTheCoreAreNotLogged() throws Exception {
        when(usersResource.me()).thenThrow(new MarmotGraphApiException(401, "Unauthorized", null, null));

        mockMvc.perform(post("/client-errors").header(HttpHeaders.AUTHORIZATION, "Bearer invalidToken")
                        .contentType(MediaType.APPLICATION_JSON).content(REPORT))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void reportsAreRateLimitedPerUser() throws Exception {
        for (int i = 0; i < ClientErrors.RATE_LIMIT; i++) {
            mockMvc.perform(post("/client-errors").header(HttpHeaders.AUTHORIZATION, "Bearer busyToken")
                    .contentType(MediaType.APPLICATION_JSON).content(REPORT)).andExpect(status().isOk());
        }
        Mockito.clearInvocations(usersResource);

        mockMvc.perform(post("/client-errors").header(HttpHeaders.AUTHORIZATION, "Bearer busyToken")
                        .contentType(MediaType.APPLICATION_JSON).content(REPORT))
                .andExpect(status().isTooManyRequests());
        verify(usersResource, never()).me();
        // Other users are not affected
        mockMvc.perform(post("/client-errors").header(HttpHeaders.AUTHORIZATION, "Bearer otherToken")
                .contentType(MediaType.APPLICATION_JSON).content(REPORT)).andExpect(status().isOk());
    }

    @Test
    void largeReportsAreRejected() throws Exception {
        mockMvc.perform(post("/client-errors").header(HttpHeaders.AUTHORIZATION, "Bearer largeToken")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"message\": \"" + "x".repeat((int) ClientErrors.MAX_REQUEST_SIZE) + "\"}"))
                .andExpect(status().isPayloadTooLarge());
    }

    @Test
    void valuesCantForgeLogLines() {
        assertThat(ClientErrors.sanitize("TypeError\n    at Sye (index.js:600:12)\r\nERROR forged", 100))
                .isEqualTo("\"TypeError |     at Sye (index.js:600:12) | ERROR forged\"");
        assertThat(ClientErrors.sanitize("\"quoted\" \\n \u001b[31mred\u2028\u00e9\t", 100))
                .isEqualTo("\"'quoted'  n  [31mred |   \"");
        assertThat(ClientErrors.sanitize(null, 100)).isEqualTo("-");
        assertThat(ClientErrors.sanitize("abcdef", 3)).isEqualTo("\"abc...\"");
    }

}
