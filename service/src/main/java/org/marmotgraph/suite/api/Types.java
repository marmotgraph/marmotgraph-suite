package org.marmotgraph.suite.api;

import lombok.AllArgsConstructor;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.Stage;
import org.marmotgraph.sdk.resources.TypeListOptions;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.marmotgraph.suite.auth.UserKey;
import org.marmotgraph.suite.types.FieldCache;
import org.marmotgraph.suite.types.FieldCache.FieldDefinition;
import org.marmotgraph.suite.types.FieldKind;
import org.marmotgraph.suite.types.TypeCache;
import org.marmotgraph.suite.types.TypeCache.TypeDefinition;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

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

    /**
     * A type whose instances can link to another type by a property.
     *
     * @param identifier the full name of the type
     * @param fieldLabel the label of the field of the type linking by the property
     * @param multiple   whether its instances can link to several instances by the property (or a single one only)
     */
    public record IncomingLinkSourceType(String identifier, String name, String color, String fieldLabel, boolean multiple) {
    }

    /**
     * A property by which the instances of the source types can link to the instances of another type.
     *
     * @param label the name of the property from the perspective of the linked instance (e.g. "Is language of") - it
     *              falls back to the name of the property
     */
    public record IncomingLinkProperty(String property, String label, List<IncomingLinkSourceType> sourceTypes) {
    }

    /**
     * The properties by which the instances of other types (or of the type itself) can link to the instances of the
     * type - those of the editable link fields declaring the type as target (sorted by their label). Derived from the
     * fields of all types the user has access to.
     *
     * @param type the identifier of the linked type
     */
    @GetMapping("/incomingLinks")
    public List<IncomingLinkProperty> incomingLinks(@AuthenticatedClient MarmotGraphClient client, @UserKey String userKey, @RequestParam String type) {
        List<TypeDefinition> types = typeCache.list(client, userKey);
        Map<String, List<FieldDefinition>> fields = fieldCache.get(client, types.stream().map(TypeDefinition::identifier).filter(Objects::nonNull).toList());
        Map<String, List<FieldDefinition>> definitionsByProperty = new LinkedHashMap<>();
        Map<String, List<IncomingLinkSourceType>> sourcesByProperty = new LinkedHashMap<>();
        types.forEach(source -> fields.getOrDefault(source.identifier(), List.of()).stream()
                .filter(field -> (field.kind() == FieldKind.LINK || field.kind() == FieldKind.LINKS) && !field.readOnly()
                        && field.identifier() != null && field.targetTypes() != null && field.targetTypes().contains(type))
                .forEach(field -> {
                    definitionsByProperty.computeIfAbsent(field.identifier(), p -> new ArrayList<>()).add(field);
                    sourcesByProperty.computeIfAbsent(field.identifier(), p -> new ArrayList<>()).add(new IncomingLinkSourceType(
                            source.identifier(), Instances.typeLabel(source.identifier(), source), source.color(), field.label(), field.kind() == FieldKind.LINKS));
                }));
        return sourcesByProperty.entrySet().stream().map(e -> new IncomingLinkProperty(e.getKey(),
                        incomingLinkLabel(definitionsByProperty.get(e.getKey())), e.getValue()))
                .sorted(Comparator.comparing(IncomingLinkProperty::label, String.CASE_INSENSITIVE_ORDER)).toList();
    }

    /**
     * The name for the reverse link defined for the property by any of the source types - or the name of the property
     * if there is none (as the incoming links of an instance are labeled).
     */
    private static String incomingLinkLabel(List<FieldDefinition> definitions) {
        return definitions.stream().map(FieldDefinition::reverseLinkLabel).filter(l -> l != null && !l.isBlank()).findFirst()
                .orElseGet(() -> definitions.getFirst().label());
    }

}
