package org.marmotgraph.suite.api;

import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.UserGroup;
import org.marmotgraph.sdk.model.UserGroupSpecification;
import org.marmotgraph.suite.auth.AcrossTenants;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Manages the user groups of the core - reusable claim patterns which the roles ({@link Permissions}), the tools
 * ({@link ToolsAdmin}) and the visibility of the tenants ({@link Tenants}) are assigned to. Everything is done on behalf
 * of the user who issued the request: defining them requires DEFINE_USER_GROUPS, reading them is also allowed with the
 * rights to manage any of the settings they are assigned to.
 */
@AcrossTenants
@RestController
@RequestMapping("/admin/userGroups")
public class UserGroups {

    /**
     * All user groups - sorted by name.
     */
    @GetMapping
    public List<UserGroup> list(@AuthenticatedClient MarmotGraphClient client) {
        return client.userGroups().list();
    }

    @PostMapping
    public UserGroup create(@AuthenticatedClient MarmotGraphClient client, @RequestBody UserGroupSpecification specification) {
        return client.userGroups().create(specification);
    }

    /**
     * Replaces the definition of the user group - it applies right away to everything the group is assigned to.
     */
    @PutMapping("/{id}")
    public UserGroup update(@AuthenticatedClient MarmotGraphClient client, @PathVariable UUID id,
                            @RequestBody UserGroupSpecification specification) {
        return client.userGroups().update(id, specification);
    }

    /**
     * Removes the user group - the core rejects it (409) as long as it is assigned to a role, a tool or a tenant.
     */
    @DeleteMapping("/{id}")
    public void delete(@AuthenticatedClient MarmotGraphClient client, @PathVariable UUID id) {
        client.userGroups().delete(id);
    }

}
