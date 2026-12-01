package org.marmotgraph.suite.api;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.marmotgraph.sdk.MarmotGraphApiException;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.RoleDefinition;
import org.marmotgraph.sdk.model.RoleMapping;
import org.marmotgraph.sdk.resources.SetupResource;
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
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(PermissionsTest.TestConfig.class)
class PermissionsTest {

    @EnableWebMvc
    @Import({Permissions.class, ApiExceptionHandler.class, AuthenticatedClientResolver.class, ArgumentResolvers.class})
    static class TestConfig {
        @Bean
        MarmotGraphClient marmotGraphClient() {
            return Mockito.mock(MarmotGraphClient.class);
        }
    }

    private static final UUID OWNERS = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID EDITORS = UUID.fromString("22222222-2222-2222-2222-222222222222");

    @Autowired
    private MarmotGraphClient client;

    private SetupResource setup;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp(@Autowired WebApplicationContext context) {
        Mockito.reset(client);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        setup = Mockito.mock(SetupResource.class);
        when(client.withToken("theToken")).thenReturn(userClient);
        when(userClient.setup()).thenReturn(setup);
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void listProvidesTheRolesWithTheirUserGroupsSortedWithGlobalFirst() throws Exception {
        when(setup.listRoleDefinitions()).thenReturn(List.of(
                new RoleDefinition(RoleMapping.OWNER, "myspace", List.of(OWNERS)),
                new RoleDefinition(RoleMapping.CONSUMER, "myspace", List.of(EDITORS, OWNERS)),
                new RoleDefinition(RoleMapping.ADMIN, null, List.of(OWNERS)),
                new RoleDefinition(null, "invalid", List.of())));

        mockMvc.perform(get("/admin/permissions").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].space").doesNotExist())
                .andExpect(jsonPath("$[0].role").value("admin"))
                .andExpect(jsonPath("$[0].userGroups[0]").value(OWNERS.toString()))
                .andExpect(jsonPath("$[1].space").value("myspace"))
                .andExpect(jsonPath("$[1].role").value("consumer"))
                .andExpect(jsonPath("$[1].userGroups.length()").value(2))
                .andExpect(jsonPath("$[2].role").value("owner"));
    }

    @Test
    void rolesAreProvidedInTheOrderOfTheCore() throws Exception {
        mockMvc.perform(get("/admin/permissions/roles"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]").value("consumer"))
                .andExpect(jsonPath("$[4]").value("admin"));
    }

    @Test
    void updateAssignsTheRoleOfTheSpaceToTheUserGroups() throws Exception {
        when(setup.addUserGroups(RoleMapping.EDITOR, "myspace", List.of(EDITORS)))
                .thenReturn(new RoleDefinition(RoleMapping.EDITOR, "myspace", List.of(EDITORS, OWNERS)));

        mockMvc.perform(patch("/admin/permissions/editor").param("space", "myspace")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"userGroups\": [\"" + EDITORS + "\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.space").value("myspace"))
                .andExpect(jsonPath("$.role").value("editor"))
                .andExpect(jsonPath("$.userGroups[0]").value(EDITORS.toString()))
                .andExpect(jsonPath("$.userGroups[1]").value(OWNERS.toString()));
    }

    @Test
    void updateWithRemoveRemovesTheUserGroupsFromTheGlobalRole() throws Exception {
        when(setup.removeUserGroups(eq(RoleMapping.ADMIN), Mockito.isNull(), eq(List.of(OWNERS))))
                .thenReturn(new RoleDefinition(RoleMapping.ADMIN, null, List.of()));

        mockMvc.perform(patch("/admin/permissions/admin").param("remove", "true").param("space", " ")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"userGroups\": [\"" + OWNERS + "\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.space").doesNotExist())
                .andExpect(jsonPath("$.userGroups").isEmpty());
        verify(setup, never()).addUserGroups(any(RoleMapping.class), any(), anyList());
    }

    @Test
    void updateWithoutUserGroupsIsRejected() throws Exception {
        mockMvc.perform(patch("/admin/permissions/admin")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"userGroups\": []}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(setup);
    }

    @Test
    void updateOfAnUnknownRoleIsRejected() throws Exception {
        mockMvc.perform(patch("/admin/permissions/superuser")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void errorsOfTheCoreAreForwarded() throws Exception {
        when(setup.listRoleDefinitions()).thenThrow(new MarmotGraphApiException(403, "You don't have the rights to show permissions", null, null));

        mockMvc.perform(get("/admin/permissions").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("You don't have the rights to show permissions"));
    }

}
