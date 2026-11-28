package org.marmotgraph.suite.api;

import lombok.extern.slf4j.Slf4j;
import org.marmotgraph.sdk.MarmotGraphApiException;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.suite.auth.AcrossTenants;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * The tenants the user can switch between in the UI. They are listed regardless of the tenant the user selected - the
 * selection might not be listed to the user anymore (and would be rejected by the core).
 */
@Slf4j
@AcrossTenants
@RestController
@RequestMapping("/tenants")
public class TenantSelection {

    /**
     * @param title the title of the tenant (as it falls back on the one of the default tenant) - null if it can't be read
     */
    public record TenantOption(String name, String title) {
    }

    /**
     * The tenants listed to the user by the core ("default" first) - those whose visibility the user matches (all of
     * them for users who manage tenants) - with their titles. Empty if the user isn't set up to see anything: the UI
     * doesn't offer the suite then.
     */
    @GetMapping
    public List<TenantOption> list(@AuthenticatedClient MarmotGraphClient client) {
        return client.tenants().list().stream().map(name -> new TenantOption(name, title(client, name))).toList();
    }

    private static String title(MarmotGraphClient client, String name) {
        try {
            Object title = client.tenants().get(name).get("title");
            return title != null && !title.toString().isBlank() ? title.toString() : null;
        } catch (MarmotGraphApiException e) {
            // The tenant is still offered - by its name
            log.warn("The definition of the tenant \"{}\" can't be read: {}", name, e.getMessage());
            return null;
        }
    }

}
