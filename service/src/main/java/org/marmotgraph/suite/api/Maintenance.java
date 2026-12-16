package org.marmotgraph.suite.api;

import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.BulkValidationStatus;
import org.marmotgraph.sdk.model.Functionality;
import org.marmotgraph.sdk.model.InferenceStatus;
import org.marmotgraph.sdk.model.ReindexStatus;
import org.marmotgraph.sdk.model.Stage;
import org.marmotgraph.suite.auth.AcrossTenants;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Set;

/**
 * The background activities of the core which maintain the whole graph (validation, inference, reindexing, ...) - their
 * status and triggering them. Each requires its own global functionality.
 */
@AcrossTenants
@RestController
@RequestMapping("/maintenance")
public class Maintenance {

    /**
     * The status of the current (or last) run of each activity - null for the ones the user isn't allowed to run, except
     * the reindexing: it blocks the manipulations of instances, so every user gets its status (without the results and
     * the error if they may not run it).
     */
    public record StatusResponse(BulkValidationStatus validation, InferenceStatus inference, ReindexStatus reindex) {
    }

    /** For every authenticated user - all statuses but the reindexing are null if the user may run none of the activities. */
    @GetMapping("/status")
    public StatusResponse status(@AuthenticatedClient MarmotGraphClient client) {
        Set<Functionality> functionalities = Users.globalFunctionalities(client);
        return new StatusResponse(
                functionalities.contains(Functionality.VALIDATE_INSTANCES) ? client.instances().validationStatus() : null,
                functionalities.contains(Functionality.INFER_SPACE) ? client.spaces().inferenceStatus() : null,
                client.graph().reindexStatus());
    }

    /** Validates the instances of the space (all spaces if none is provided) - the core answers 409 if a validation runs already. */
    @PostMapping("/validation")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public BulkValidationStatus validate(@AuthenticatedClient MarmotGraphClient client, @RequestParam(required = false) String space) {
        return client.instances().validateAll(blankToNull(space));
    }

    /**
     * Infers the instances of the space (all spaces if none is provided) - with {@code force} even the ones which haven't
     * changed. The core answers 409 if an inference runs already.
     */
    @PostMapping("/inference")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public InferenceStatus infer(@AuthenticatedClient MarmotGraphClient client, @RequestParam(required = false) String space,
                                 @RequestParam(defaultValue = "false") boolean force) {
        String s = blankToNull(space);
        return s != null ? client.spaces().triggerInference(s, force) : client.spaces().triggerInferenceAll(force);
    }

    /**
     * Rebuilds the graph database of the stage (all stages if none is provided) - the core rejects manipulations of
     * instances while it runs and answers 409 if a reindexing runs already.
     */
    @PostMapping("/reindex")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public ReindexStatus reindex(@AuthenticatedClient MarmotGraphClient client, @RequestParam(required = false) Stage stage) {
        return client.graph().reindex(stage);
    }

    /** Tries to resolve all links which point to instances not known so far - returns once done. */
    @PostMapping("/resolve")
    public void resolveRelations(@AuthenticatedClient MarmotGraphClient client) {
        client.spaces().resolveRelations();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
