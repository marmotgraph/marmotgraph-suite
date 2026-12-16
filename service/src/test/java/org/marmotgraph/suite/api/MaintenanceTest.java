package org.marmotgraph.suite.api;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.marmotgraph.sdk.MarmotGraphApiException;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.BulkValidationStatus;
import org.marmotgraph.sdk.model.Functionality;
import org.marmotgraph.sdk.model.FunctionalityInstance;
import org.marmotgraph.sdk.model.InferenceStatus;
import org.marmotgraph.sdk.model.ReindexStatus;
import org.marmotgraph.sdk.model.Stage;
import org.marmotgraph.sdk.model.UserWithRoles;
import org.marmotgraph.sdk.resources.GraphResource;
import org.marmotgraph.sdk.resources.InstancesResource;
import org.marmotgraph.sdk.resources.SpacesResource;
import org.marmotgraph.sdk.resources.UsersResource;
import org.marmotgraph.suite.auth.AuthenticatedClientResolver;
import org.marmotgraph.suite.configuration.ArgumentResolvers;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(MaintenanceTest.TestConfig.class)
class MaintenanceTest {

    @EnableWebMvc
    @Import({Maintenance.class, ApiExceptionHandler.class, AuthenticatedClientResolver.class, ArgumentResolvers.class})
    static class TestConfig {
        @Bean
        MarmotGraphClient marmotGraphClient() {
            return Mockito.mock(MarmotGraphClient.class);
        }
    }

    @Autowired
    private MarmotGraphClient client;

    private UsersResource users;
    private InstancesResource instances;
    private SpacesResource spaces;
    private GraphResource graph;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp(@Autowired WebApplicationContext context) {
        Mockito.reset(client);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        users = Mockito.mock(UsersResource.class);
        instances = Mockito.mock(InstancesResource.class);
        spaces = Mockito.mock(SpacesResource.class);
        graph = Mockito.mock(GraphResource.class);
        when(client.withToken("theToken")).thenReturn(userClient);
        when(userClient.users()).thenReturn(users);
        when(userClient.instances()).thenReturn(instances);
        when(userClient.spaces()).thenReturn(spaces);
        when(userClient.graph()).thenReturn(graph);
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    private void granted(Functionality... functionalities) {
        when(users.myRoles()).thenReturn(new UserWithRoles(null, Arrays.stream(functionalities)
                .map(f -> new FunctionalityInstance(f, null, null)).toList()));
    }

    @Test
    void statusContainsTheActivitiesTheUserMayRun() throws Exception {
        granted(Functionality.INFER_SPACE, Functionality.REINDEX_GRAPH);
        when(spaces.inferenceStatus()).thenReturn(InferenceStatus.fromMap(Map.of("state", "RUNNING", "total", 400, "processed", 100)));
        when(graph.reindexStatus()).thenReturn(ReindexStatus.fromMap(Map.of("state", "IDLE")));

        mockMvc.perform(get("/maintenance/status").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.validation").doesNotExist())
                .andExpect(jsonPath("$.inference.state").value("RUNNING"))
                .andExpect(jsonPath("$.inference.processed").value(100))
                .andExpect(jsonPath("$.reindex.state").value("IDLE"));
        verify(instances, never()).validationStatus();
    }

    @Test
    void statusContainsTheReindexingForEveryUser() throws Exception {
        granted();
        when(graph.reindexStatus()).thenReturn(ReindexStatus.fromMap(Map.of("state", "RUNNING", "stages", List.of("IN_PROGRESS"))));

        mockMvc.perform(get("/maintenance/status").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.validation").doesNotExist())
                .andExpect(jsonPath("$.inference").doesNotExist())
                .andExpect(jsonPath("$.reindex.state").value("RUNNING"));
        verify(instances, never()).validationStatus();
        verify(spaces, never()).inferenceStatus();
    }

    @Test
    void statusOnlyGrantedForTheSpaceDoesntCount() throws Exception {
        when(users.myRoles()).thenReturn(new UserWithRoles(null, List.of(new FunctionalityInstance(Functionality.INFER_SPACE, "myspace", null))));

        mockMvc.perform(get("/maintenance/status").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inference").doesNotExist());
        verify(spaces, never()).inferenceStatus();
    }

    @Test
    void validationOfAllSpacesIgnoresABlankSpace() throws Exception {
        when(instances.validateAll(null)).thenReturn(BulkValidationStatus.fromMap(Map.of("state", "RUNNING")));

        mockMvc.perform(post("/maintenance/validation").param("space", " ").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.state").value("RUNNING"));
    }

    @Test
    void inferenceOfASpaceForwardsForce() throws Exception {
        when(spaces.triggerInference("myspace", true)).thenReturn(InferenceStatus.fromMap(Map.of("state", "RUNNING", "space", "myspace")));

        mockMvc.perform(post("/maintenance/inference").param("space", "myspace").param("force", "true")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.space").value("myspace"));
        verify(spaces, never()).triggerInferenceAll(any(Boolean.class));
    }

    @Test
    void inferenceOfAllSpaces() throws Exception {
        when(spaces.triggerInferenceAll(false)).thenReturn(InferenceStatus.fromMap(Map.of("state", "RUNNING")));

        mockMvc.perform(post("/maintenance/inference").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.state").value("RUNNING"));
    }

    @Test
    void reindexOfAStage() throws Exception {
        when(graph.reindex(Stage.RELEASED)).thenReturn(ReindexStatus.fromMap(Map.of("state", "RUNNING", "stages", List.of("RELEASED"))));

        mockMvc.perform(post("/maintenance/reindex").param("stage", "RELEASED").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.stages[0]").value("RELEASED"));
    }

    @Test
    void reindexWhileRunningIsAConflict() throws Exception {
        when(graph.reindex(null)).thenThrow(new MarmotGraphApiException(409, "The graph is reindexed already", null, null));

        mockMvc.perform(post("/maintenance/reindex").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isConflict());
    }

    @Test
    void resolveRelations() throws Exception {
        mockMvc.perform(post("/maintenance/resolve").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk());
        verify(spaces).resolveRelations();
    }
}
