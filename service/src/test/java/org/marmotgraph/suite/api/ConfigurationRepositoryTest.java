package org.marmotgraph.suite.api;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.marmotgraph.sdk.MarmotGraphApiException;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.ConfigurationMode;
import org.marmotgraph.sdk.model.ConfigurationPendingChange;
import org.marmotgraph.sdk.model.ConfigurationPushResult;
import org.marmotgraph.sdk.model.ConfigurationRepositoryStatus;
import org.marmotgraph.sdk.resources.ConfigurationResource;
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

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(ConfigurationRepositoryTest.TestConfig.class)
class ConfigurationRepositoryTest {

    @EnableWebMvc
    @Import({ConfigurationRepository.class, ApiExceptionHandler.class, AuthenticatedClientResolver.class, ArgumentResolvers.class})
    static class TestConfig {
        @Bean
        MarmotGraphClient marmotGraphClient() {
            return Mockito.mock(MarmotGraphClient.class);
        }
    }

    @Autowired
    private MarmotGraphClient client;

    private ConfigurationResource configuration;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp(@Autowired WebApplicationContext context) {
        Mockito.reset(client);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        configuration = Mockito.mock(ConfigurationResource.class);
        when(client.withToken("theToken")).thenReturn(userClient);
        when(userClient.configuration()).thenReturn(configuration);
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void modeTellsWhetherTheConfigurationIsReadOnly() throws Exception {
        when(configuration.mode()).thenReturn(ConfigurationMode.fromMap(Map.of("mode", "PULL", "branch", "main")));

        mockMvc.perform(get("/configuration/mode").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mode").value("PULL"))
                .andExpect(jsonPath("$.readOnly").value(true))
                .andExpect(jsonPath("$.branch").value("main"))
                .andExpect(jsonPath("$.unsavedChangesSince").doesNotExist());
    }

    @Test
    void modeProvidesSinceWhenThereAreUnsavedChanges() throws Exception {
        when(configuration.mode()).thenReturn(ConfigurationMode.fromMap(Map.of("mode", "BIDIRECTIONAL", "branch", "main", "unsavedChangesSince", "2026-12-10T08:15:00Z")));

        mockMvc.perform(get("/configuration/mode").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mode").value("BIDIRECTIONAL"))
                .andExpect(jsonPath("$.readOnly").value(false))
                .andExpect(jsonPath("$.unsavedChangesSince").value(Instant.parse("2026-12-10T08:15:00Z").toString()));
    }

    @Test
    void changesListTheUnsavedFilesWithTheirDiff() throws Exception {
        when(configuration.changes()).thenReturn(List.of(new ConfigurationPendingChange("userGroups.json", "MODIFIED", "@@ -1 +1 @@\n-a\n+b\n")));

        mockMvc.perform(get("/configuration/changes").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].path").value("userGroups.json"))
                .andExpect(jsonPath("$[0].change").value("MODIFIED"))
                .andExpect(jsonPath("$[0].diff").value("@@ -1 +1 @@\n-a\n+b\n"));
    }

    @Test
    void aForcedSyncDiscardsTheUnsavedChanges() throws Exception {
        when(configuration.status()).thenReturn(ConfigurationRepositoryStatus.fromMap(Map.of("configured", true, "syncedCommit", "abc123")));
        when(configuration.synchronize(true)).thenReturn(ConfigurationRepositoryStatus.fromMap(Map.of("configured", true, "syncedCommit", "abc123")));

        mockMvc.perform(post("/configuration/sync").param("force", "true").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.commit").value("abc123"))
                .andExpect(jsonPath("$.error").doesNotExist());
        verify(configuration).synchronize(true);
    }

    @Test
    void pushForwardsTheCommitMessage() throws Exception {
        when(configuration.push("Add the curators")).thenReturn(new ConfigurationPushResult("abc123", List.of(new ConfigurationPushResult.Change("userGroups.json", "MODIFIED"))));

        mockMvc.perform(post("/configuration/push").header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"message\": \"Add the curators\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.commit").value("abc123"))
                .andExpect(jsonPath("$.changes[0].path").value("userGroups.json"));
    }

    @Test
    void pushWithoutABodyUsesTheDefaultMessage() throws Exception {
        when(configuration.push(null)).thenReturn(new ConfigurationPushResult(null, List.of()));

        mockMvc.perform(post("/configuration/push").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes").isEmpty());
    }

    @Test
    void conflictsOfThePushAreReported() throws Exception {
        when(configuration.push(null)).thenThrow(new MarmotGraphApiException(409, "The changes can't be merged", null, null));

        mockMvc.perform(post("/configuration/push").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("The changes can't be merged"));
    }

    @Test
    void syncTellsWhetherANewCommitHasBeenApplied() throws Exception {
        when(configuration.status()).thenReturn(ConfigurationRepositoryStatus.fromMap(Map.of("configured", true, "syncedCommit", "abc123")));
        when(configuration.synchronize(false)).thenReturn(ConfigurationRepositoryStatus.fromMap(Map.of("configured", true, "syncedCommit", "def456")));

        mockMvc.perform(post("/configuration/sync").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.commit").value("def456"))
                .andExpect(jsonPath("$.applied").value(true))
                .andExpect(jsonPath("$.error").doesNotExist());
    }

    @Test
    void syncReportsWhyTheCommitCouldNotBeApplied() throws Exception {
        when(configuration.status()).thenReturn(ConfigurationRepositoryStatus.fromMap(Map.of("configured", true, "syncedCommit", "abc123")));
        when(configuration.synchronize(false)).thenReturn(ConfigurationRepositoryStatus.fromMap(
                Map.of("configured", true, "syncedCommit", "abc123", "failedCommit", "def456", "error", "Unknown user group 'curators'")));

        mockMvc.perform(post("/configuration/sync").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.applied").value(false))
                .andExpect(jsonPath("$.error").value("Unknown user group 'curators'"));
    }

}
