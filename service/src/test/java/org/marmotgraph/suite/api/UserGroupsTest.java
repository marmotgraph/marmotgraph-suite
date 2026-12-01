package org.marmotgraph.suite.api;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.marmotgraph.sdk.MarmotGraphApiException;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.UserGroup;
import org.marmotgraph.sdk.model.UserGroupSpecification;
import org.marmotgraph.sdk.resources.UserGroupsResource;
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

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(UserGroupsTest.TestConfig.class)
class UserGroupsTest {

    private static final UUID CURATORS = UUID.fromString("11111111-1111-1111-1111-111111111111");

    @EnableWebMvc
    @Import({UserGroups.class, ApiExceptionHandler.class, AuthenticatedClientResolver.class, ArgumentResolvers.class})
    static class TestConfig {
        @Bean
        MarmotGraphClient marmotGraphClient() {
            return Mockito.mock(MarmotGraphClient.class);
        }
    }

    @Autowired
    private MarmotGraphClient client;

    private UserGroupsResource userGroups;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp(@Autowired WebApplicationContext context) {
        Mockito.reset(client);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        userGroups = Mockito.mock(UserGroupsResource.class);
        when(client.withToken("theToken")).thenReturn(userClient);
        when(userClient.userGroups()).thenReturn(userGroups);
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void listProvidesTheUserGroupsWithTheirClaims() throws Exception {
        when(userGroups.list()).thenReturn(List.of(new UserGroup(CURATORS, "Curators", "The curation team", Map.of("groups", List.of("^/curators$")))));

        mockMvc.perform(get("/admin/userGroups").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(CURATORS.toString()))
                .andExpect(jsonPath("$[0].name").value("Curators"))
                .andExpect(jsonPath("$[0].claims.groups[0]").value("^/curators$"));
    }

    @Test
    void specificationsAreForwarded() throws Exception {
        UserGroupSpecification specification = new UserGroupSpecification("Curators", null, Map.of("authenticated", true));
        when(userGroups.create(specification)).thenReturn(new UserGroup(CURATORS, "Curators", null, Map.of("authenticated", true)));
        when(userGroups.update(CURATORS, specification)).thenReturn(new UserGroup(CURATORS, "Curators", null, Map.of("authenticated", true)));
        String body = "{\"name\": \"Curators\", \"claims\": {\"authenticated\": true}}";

        mockMvc.perform(post("/admin/userGroups").header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(CURATORS.toString()));
        mockMvc.perform(put("/admin/userGroups/" + CURATORS).header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk());
        verify(userGroups).create(specification);
        verify(userGroups).update(CURATORS, specification);
    }

    @Test
    void deletingAnAssignedUserGroupForwardsTheConflictOfTheCore() throws Exception {
        Mockito.doThrow(new MarmotGraphApiException(409, "The user group is still assigned", null, null)).when(userGroups).delete(CURATORS);

        mockMvc.perform(delete("/admin/userGroups/" + CURATORS).header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("The user group is still assigned"));
    }

}
