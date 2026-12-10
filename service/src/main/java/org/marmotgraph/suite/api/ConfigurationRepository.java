package org.marmotgraph.suite.api;

import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.ConfigurationMode;
import org.marmotgraph.sdk.model.ConfigurationPushResult;
import org.marmotgraph.suite.auth.AcrossTenants;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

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

    /** For every authenticated user. */
    @GetMapping("/mode")
    public ModeResponse mode(@AuthenticatedClient MarmotGraphClient client) {
        ConfigurationMode mode = client.configuration().mode();
        return new ModeResponse(mode.mode() != null ? mode.mode().name() : null, mode.isReadOnly(), mode.branch(), mode.unsavedChangesSince());
    }

    /**
     * Saves the changes made through the API in the configuration repository (BIDIRECTIONAL mode) - requires
     * PUSH_CONFIGURATION. The core answers 409 if git can't merge them with the branch.
     */
    @PostMapping("/push")
    public ConfigurationPushResult push(@AuthenticatedClient MarmotGraphClient client, @RequestBody(required = false) PushRequest request) {
        return client.configuration().push(request != null ? request.message() : null);
    }

}
