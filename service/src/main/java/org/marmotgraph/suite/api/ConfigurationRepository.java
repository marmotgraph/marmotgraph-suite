package org.marmotgraph.suite.api;

import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.ConfigurationMode;
import org.marmotgraph.sdk.model.ConfigurationPendingChange;
import org.marmotgraph.sdk.model.ConfigurationPushResult;
import org.marmotgraph.sdk.model.ConfigurationRepositoryStatus;
import org.marmotgraph.suite.auth.AcrossTenants;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Objects;

/**
 * Where the core keeps its configuration (user groups, spaces, permissions, tenants and tools): in its database only
 * (DATABASE), applied from a git repository with the API refusing changes (PULL), or applied from a git repository with
 * the changes made through the API saved back into it (BIDIRECTIONAL).
 */
@AcrossTenants
@RestController
@RequestMapping("/configuration")
public class ConfigurationRepository {

    /**
     * @param mode                DATABASE, PULL, BIDIRECTIONAL or UNKNOWN (a mode this version doesn't know)
     * @param readOnly            if the core refuses changes of the configuration through the API
     * @param branch              the branch of the configuration repository - null in the DATABASE mode
     * @param unsavedChangesSince since when there are changes which aren't saved in the repository yet - null if none
     */
    public record ModeResponse(String mode, boolean readOnly, String branch, Instant unsavedChangesSince) {
    }

    /** @param message the commit message - a default one is used if missing */
    public record PushRequest(String message) {
    }

    /**
     * @param commit  the commit the configuration is synchronized with afterwards
     * @param applied if a new commit has been applied by this synchronization
     * @param error   why the repository couldn't be checked or its commit couldn't be applied - null if it succeeded
     */
    public record SyncResponse(String commit, boolean applied, String error) {
    }

    /** For every authenticated user. */
    @GetMapping("/mode")
    public ModeResponse mode(@AuthenticatedClient MarmotGraphClient client) {
        ConfigurationMode mode = client.configuration().mode();
        return new ModeResponse(mode.mode() != null ? mode.mode().name() : null, mode.isReadOnly(), mode.branch(), mode.unsavedChangesSince());
    }

    /**
     * The changes made through the API which aren't saved in the configuration repository yet (BIDIRECTIONAL mode) -
     * the changed files with their diff. Requires PUSH_CONFIGURATION.
     */
    @GetMapping("/changes")
    public List<ConfigurationPendingChange> changes(@AuthenticatedClient MarmotGraphClient client) {
        return client.configuration().changes();
    }

    /**
     * Saves the changes made through the API in the configuration repository (BIDIRECTIONAL mode) - requires
     * PUSH_CONFIGURATION. The core answers 409 if git can't merge them with the branch.
     */
    @PostMapping("/push")
    public ConfigurationPushResult push(@AuthenticatedClient MarmotGraphClient client, @RequestBody(required = false) PushRequest request) {
        return client.configuration().push(request != null ? request.message() : null);
    }

    /**
     * Checks the repository right away and applies a new commit (PULL and BIDIRECTIONAL mode) - requires
     * SYNC_CONFIGURATION. In the BIDIRECTIONAL mode, the core doesn't apply new commits while there are unsaved changes -
     * force applies the repository anyway and discards them (reverts the configuration to the repository).
     */
    @PostMapping("/sync")
    public SyncResponse sync(@AuthenticatedClient MarmotGraphClient client, @RequestParam(value = "force", defaultValue = "false") boolean force) {
        String before = client.configuration().status().syncedCommit();
        ConfigurationRepositoryStatus after = client.configuration().synchronize(force);
        String error = after.lastCheckError() != null ? after.lastCheckError() : after.failedCommit() != null ? after.error() : null;
        return new SyncResponse(after.syncedCommit(), !Objects.equals(before, after.syncedCommit()), error);
    }

}
