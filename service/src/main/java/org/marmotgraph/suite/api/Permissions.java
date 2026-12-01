package org.marmotgraph.suite.api;

import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.RoleMapping;
import org.marmotgraph.suite.auth.AcrossTenants;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Manages the assignment of the roles of the MarmotGraph core (globally or per space) to user groups (see
 * {@link UserGroups}) - on behalf of the user who issued the request (who needs the rights to manage permissions in the
 * core).
 */
@AcrossTenants
@RestController
@RequestMapping("/admin/permissions")
public class Permissions {

    /**
     * The user groups whose users are granted a role - globally if the space is null.
     *
     * @param userGroups the ids of the user groups (sorted by their name) - empty if the role isn't assigned
     */
    public record RoleDefinition(String space, String role, List<UUID> userGroups) {
    }

    /**
     * @param userGroups the ids of the user groups to add to (or remove from) a role
     */
    public record UserGroupAssignment(List<UUID> userGroups) {
    }

    /**
     * The roles assigned in the core - sorted by space (global first) and role (in the order of the roles of the core).
     */
    @GetMapping
    public List<RoleDefinition> list(@AuthenticatedClient MarmotGraphClient client) {
        return client.setup().listRoleDefinitions().stream().map(Permissions::roleDefinition).filter(Objects::nonNull)
                .sorted(Comparator.comparing((RoleDefinition d) -> d.space() != null ? d.space() : "")
                        .thenComparing(d -> roleOrder(d.role())))
                .toList();
    }

    /**
     * The roles user groups can be assigned to - in the order of the roles of the core (each one inheriting the
     * functionalities of the previous ones - except for admin).
     */
    @GetMapping("/roles")
    public List<String> roles() {
        return Arrays.stream(RoleMapping.values()).map(Permissions::roleName).toList();
    }

    /**
     * Assigns the role to the user groups (or removes them from it if remove is set) - the role is returned with all of
     * its remaining user groups (none if it isn't assigned anymore).
     *
     * @param space the space the role is assigned for - global if absent
     */
    @PatchMapping("/{role}")
    public RoleDefinition update(@AuthenticatedClient MarmotGraphClient client, @PathVariable String role,
                                 @RequestParam(required = false) String space, @RequestParam(defaultValue = "false") boolean remove,
                                 @RequestBody UserGroupAssignment assignment) {
        RoleMapping roleMapping = roleMapping(role);
        if (assignment == null || assignment.userGroups() == null || assignment.userGroups().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At least one user group is required");
        }
        String spaceName = space != null && !space.isBlank() ? space.trim() : null;
        org.marmotgraph.sdk.model.RoleDefinition result = remove
                ? client.setup().removeUserGroups(roleMapping, spaceName, assignment.userGroups())
                : client.setup().addUserGroups(roleMapping, spaceName, assignment.userGroups());
        return new RoleDefinition(spaceName, roleName(roleMapping), userGroups(result));
    }

    static RoleDefinition roleDefinition(org.marmotgraph.sdk.model.RoleDefinition definition) {
        if (definition == null || definition.role() == null) {
            return null;
        }
        String space = definition.space() != null && !definition.space().isBlank() ? definition.space() : null;
        return new RoleDefinition(space, roleName(definition.role()), userGroups(definition));
    }

    private static List<UUID> userGroups(org.marmotgraph.sdk.model.RoleDefinition definition) {
        return definition != null && definition.userGroups() != null ? definition.userGroups() : List.of();
    }

    private static RoleMapping roleMapping(String role) {
        return Arrays.stream(RoleMapping.values()).filter(r -> roleName(r).equalsIgnoreCase(role)).findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, String.format("Unknown role \"%s\"", role)));
    }

    /**
     * The name the core identifies the role with in its definitions.
     */
    static String roleName(RoleMapping role) {
        return role.name().toLowerCase();
    }

    private static int roleOrder(String role) {
        return Arrays.stream(RoleMapping.values()).filter(r -> roleName(r).equals(role)).findFirst()
                .map(Enum::ordinal).orElse(Integer.MAX_VALUE);
    }

}
