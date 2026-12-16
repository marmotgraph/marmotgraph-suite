package org.marmotgraph.suite.api;

import lombok.AllArgsConstructor;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.Stage;
import org.marmotgraph.sdk.resources.TypeListOptions;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.marmotgraph.suite.auth.UserKey;
import org.marmotgraph.suite.types.FieldCache;
import org.marmotgraph.suite.types.TypeCache;
import org.marmotgraph.suite.types.TypeCache.TypeDefinition;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Provides the types the user has access to (e.g. to filter the instances by) from the {@link TypeCache} - and the
 * fields of a type from the {@link FieldCache} (e.g. to fill in a new instance).
 */
@AllArgsConstructor
@RestController
@RequestMapping("/types")
public class Types {

    private final TypeCache typeCache;
    private final FieldCache fieldCache;

    /**
     * The types the user has access to.
     *
     * @param withInstances if only the types with at least one instance (in the spaces readable by the user) are to be
     *                      listed - e.g. since filtering by the others can't lead to any result. Not cached, since the
     *                      number of instances changes with every creation / deletion.
     */
    @GetMapping
    public List<TypeDefinition> list(@AuthenticatedClient MarmotGraphClient client, @UserKey String userKey, @RequestParam(defaultValue = "false") boolean withInstances) {
        if (withInstances) {
            return client.types().list(TypeListOptions.builder().stage(Stage.IN_PROGRESS).withOccurrenceCount(true).build()).allItems()
                    .filter(type -> type.occurrences() != null && type.occurrences() > 0).map(TypeDefinition::of).toList();
        }
        return typeCache.list(client, userKey);
    }

    /**
     * The fields of the type (in the order they are to be shown) - all empty, as for a new instance of it. Empty if
     * the type is unknown.
     *
     * @param type the identifier of the type
     */
    @GetMapping("/fields")
    public List<Instances.Field> fields(@AuthenticatedClient MarmotGraphClient client, @RequestParam String type) {
        return fieldCache.get(client, type).stream().map(d -> Instances.field(d, null, Instances.Definitions.NONE)).toList();
    }

}
