package org.marmotgraph.suite.api;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.marmotgraph.sdk.MarmotGraphApiException;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.LoginConfiguration;
import org.marmotgraph.sdk.model.Property;
import org.marmotgraph.sdk.model.PropertySpecification;
import org.marmotgraph.sdk.model.TenantDefinition;
import org.marmotgraph.sdk.model.ThemeVariables;
import org.marmotgraph.sdk.model.RoleDefinition;
import org.marmotgraph.sdk.model.RoleMapping;
import org.marmotgraph.sdk.model.SpaceInformation;
import org.marmotgraph.sdk.model.SpaceSpecification;
import org.marmotgraph.sdk.model.Tool;
import org.marmotgraph.sdk.model.ToolCategory;
import org.marmotgraph.sdk.model.ToolDefinition;
import org.marmotgraph.sdk.model.ToolSpecification;
import org.marmotgraph.sdk.model.TypeInformation;
import org.marmotgraph.sdk.model.TypeSpecification;
import org.marmotgraph.sdk.model.UserGroup;
import org.marmotgraph.sdk.model.UserGroupSpecification;
import org.marmotgraph.sdk.model.ValidationSchema;
import org.marmotgraph.sdk.pagination.Page;
import org.marmotgraph.sdk.resources.PropertiesResource;
import org.marmotgraph.sdk.resources.SetupResource;
import org.marmotgraph.sdk.resources.SpaceListOptions;
import org.marmotgraph.sdk.resources.SpacesResource;
import org.marmotgraph.sdk.resources.TenantsResource;
import org.marmotgraph.sdk.resources.ToolsResource;
import org.marmotgraph.sdk.resources.TypeListOptions;
import org.marmotgraph.sdk.resources.TypesResource;
import org.marmotgraph.sdk.resources.UserGroupsResource;
import org.marmotgraph.suite.auth.AuthenticatedClientResolver;
import org.marmotgraph.suite.cache.ThemeCache;
import org.marmotgraph.suite.configuration.ArgumentResolvers;
import org.marmotgraph.suite.spaces.SpaceCache;
import org.marmotgraph.suite.types.FieldCache;
import org.marmotgraph.suite.types.TypeCache;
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

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(SettingsTransferTest.TestConfig.class)
class SettingsTransferTest {

    private static final UUID SEARCH = UUID.fromString("5b0e6f0c-3f8e-4a43-9a51-6d1c2f9e7b10");
    private static final UUID DATASET_SEARCH = UUID.fromString("0d6c2a9e-8f61-4c1b-b2a4-3e2f1c0d9a87");
    private static final UUID OWNERS = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID EVERYBODY = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A};
    private static final String CSS = "@import url(https://fonts.example.org/inter.css);\n\nhtml, body, html * {\n  font-family: var(--mg-font-family);\n}\n\n:root {\n  --mg-font-family: Inter;\n  --mg-accent: #000;\n}\n\n.custom { color: red; }";

    @EnableWebMvc
    @Import({SettingsTransfer.class, UserGroups.class, SpaceManagement.class, Permissions.class, Tenants.class, ToolsAdmin.class, Modeler.class, ApiExceptionHandler.class,
            AuthenticatedClientResolver.class, ArgumentResolvers.class})
    static class TestConfig {
        @Bean
        MarmotGraphClient marmotGraphClient() {
            return Mockito.mock(MarmotGraphClient.class);
        }

        @Bean
        ThemeCache themeCache() {
            return Mockito.mock(ThemeCache.class);
        }

        @Bean
        SpaceCache spaceCache() {
            return Mockito.mock(SpaceCache.class);
        }

        @Bean
        TypeCache typeCache() {
            return Mockito.mock(TypeCache.class);
        }

        @Bean
        FieldCache fieldCache() {
            return Mockito.mock(FieldCache.class);
        }
    }

    @Autowired
    private MarmotGraphClient client;

    private SpacesResource spaces;
    private SetupResource setup;
    private TenantsResource tenants;
    private ToolsResource tools;
    private UserGroupsResource userGroups;
    private TypesResource types;
    private PropertiesResource properties;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp(@Autowired WebApplicationContext context) {
        Mockito.reset(client);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        spaces = Mockito.mock(SpacesResource.class);
        setup = Mockito.mock(SetupResource.class);
        tenants = Mockito.mock(TenantsResource.class);
        tools = Mockito.mock(ToolsResource.class);
        userGroups = Mockito.mock(UserGroupsResource.class);
        types = Mockito.mock(TypesResource.class);
        properties = Mockito.mock(PropertiesResource.class);
        when(client.withToken("theToken")).thenReturn(userClient);
        when(userClient.spaces()).thenReturn(spaces);
        when(userClient.setup()).thenReturn(setup);
        when(userClient.tenants()).thenReturn(tenants);
        when(userClient.tools()).thenReturn(tools);
        when(userClient.userGroups()).thenReturn(userGroups);
        when(userClient.types()).thenReturn(types);
        when(userClient.properties()).thenReturn(properties);
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    @SuppressWarnings("unchecked")
    void exportContainsTheSettingsOfAllSections() throws Exception {
        Page<SpaceInformation> page = Mockito.mock(Page.class);
        when(page.allItems()).thenReturn(Stream.of(new SpaceInformation("specified", "specified", List.of("MANAGE_SPACE")),
                new SpaceInformation("unspecified", "unspecified", List.of("MANAGE_SPACE"))));
        when(spaces.list(any(SpaceListOptions.class))).thenReturn(page);
        when(spaces.getSpecification("specified")).thenReturn(new SpaceSpecification(null, "specified", true, false, true, true));
        when(spaces.getSpecification("unspecified")).thenReturn(new SpaceSpecification(null, "unspecified", false, false, false, false));
        when(userGroups.list()).thenReturn(List.of(new UserGroup(EVERYBODY, "Everybody", "All users", Map.of("authenticated", true)),
                new UserGroup(OWNERS, "Owners", null, Map.of("email", "owner@example.org"))));
        when(setup.listRoleDefinitions()).thenReturn(List.of(new RoleDefinition(RoleMapping.OWNER, "specified", List.of(OWNERS))));
        when(tenants.list()).thenReturn(List.of("default", "mytenant"));
        when(tenants.get(anyString())).thenReturn(new TenantDefinition("My Tenant", null, null, null, null));
        when(tenants.get("mytenant")).thenReturn(new TenantDefinition("My Tenant", null, null,
                new LoginConfiguration(false, List.of(new LoginConfiguration.IdentityProvider("github", null))), List.of(EVERYBODY)));
        when(tenants.getCss(anyString())).thenReturn(CSS);
        when(tenants.getThemeVariables(anyString())).thenReturn(ThemeVariables.none());
        when(tenants.getThemeVariables("mytenant")).thenReturn(ThemeVariables.builder()
                .colors(ThemeVariables.Colors.builder().accent("#3a6b20").build()).build());
        when(tenants.getSpaceRestriction("mytenant")).thenReturn(Optional.of(List.of("specified")));
        when(tenants.getLogo("mytenant", false)).thenReturn(Optional.of(PNG));
        when(tenants.getLogo(anyString(), eq(true))).thenReturn(Optional.empty());
        when(tenants.getLogo("default", false)).thenReturn(Optional.empty());
        when(tenants.getFavicon("default")).thenReturn(Optional.empty());
        when(tenants.getFavicon("mytenant")).thenReturn(Optional.of("<svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes(StandardCharsets.UTF_8)));
        when(tools.listCategories()).thenReturn(List.of(new ToolCategory(SEARCH, "Search", "<svg/>")));
        when(tools.listDefinitions()).thenReturn(List.of(new ToolDefinition(DATASET_SEARCH, "Dataset search", null,
                new Tool.CategoryReference(SEARCH, "Search"), "https://search.example.org", List.of(EVERYBODY), List.of("mytenant"))));

        mockTypes();

        mockMvc.perform(get("/admin/settings/export").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.format").value(SettingsTransfer.FORMAT))
                .andExpect(jsonPath("$.version").value(SettingsTransfer.VERSION))
                // The user groups are exported by name - the settings refer to them by name as well
                .andExpect(jsonPath("$.userGroups.length()").value(2))
                .andExpect(jsonPath("$.userGroups[0].name").value("Everybody"))
                .andExpect(jsonPath("$.userGroups[0].claims.authenticated").value(true))
                .andExpect(jsonPath("$.userGroups[0].id").doesNotExist())
                .andExpect(jsonPath("$.userGroups[1].description").doesNotExist())
                .andExpect(jsonPath("$.spaces.length()").value(1))
                .andExpect(jsonPath("$.spaces[0].identifier").value("specified"))
                .andExpect(jsonPath("$.spaces[0].autoRelease").value(true))
                .andExpect(jsonPath("$.spaces[0].deferCache").value(true))
                .andExpect(jsonPath("$.permissions[0].space").value("specified"))
                .andExpect(jsonPath("$.permissions[0].role").value("owner"))
                .andExpect(jsonPath("$.permissions[0].userGroups[0]").value("Owners"))
                // The default tenant is exported as well - it never has a space restriction
                .andExpect(jsonPath("$.tenants.length()").value(2))
                .andExpect(jsonPath("$.tenants[0].name").value("default"))
                .andExpect(jsonPath("$.tenants[0].spaceRestriction").doesNotExist())
                .andExpect(jsonPath("$.tenants[0].login").doesNotExist())
                .andExpect(jsonPath("$.tenants[0].visibility").doesNotExist())
                .andExpect(jsonPath("$.tenants[1].name").value("mytenant"))
                .andExpect(jsonPath("$.tenants[1].spaceRestriction[0]").value("specified"))
                .andExpect(jsonPath("$.tenants[1].login.localLogin").value(false))
                .andExpect(jsonPath("$.tenants[1].login.identityProviders[0].alias").value("github"))
                .andExpect(jsonPath("$.tenants[1].visibility[0]").value("Everybody"))
                .andExpect(jsonPath("$.tenants[1].theme.font.fontFamily").value("Inter"))
                .andExpect(jsonPath("$.tenants[1].theme.customCss").value(".custom { color: red; }"))
                // Only the theme variables the tenant overrides itself - not the inherited ones
                .andExpect(jsonPath("$.tenants[1].theme.variables.colors.accent").value("#3a6b20"))
                .andExpect(jsonPath("$.tenants[1].theme.variables.sizes").doesNotExist())
                .andExpect(jsonPath("$.tenants[1].resolvedVariables").doesNotExist())
                .andExpect(jsonPath("$.tenants[1].images.length()").value(2))
                .andExpect(jsonPath("$.tenants[1].images[0].image").value("logo"))
                .andExpect(jsonPath("$.tenants[1].images[0].darkMode").value(false))
                .andExpect(jsonPath("$.tenants[1].images[0].contentType").value("image/png"))
                .andExpect(jsonPath("$.tenants[1].images[0].data").value(Base64.getEncoder().encodeToString(PNG)))
                .andExpect(jsonPath("$.tenants[1].images[1].image").value("favicon"))
                .andExpect(jsonPath("$.tenants[1].images[1].darkMode").doesNotExist())
                .andExpect(jsonPath("$.tenants[1].images[1].contentType").value("image/svg+xml"))
                .andExpect(jsonPath("$.tools.categories[0].name").value("Search"))
                .andExpect(jsonPath("$.tools.categories[0].id").doesNotExist())
                .andExpect(jsonPath("$.tools.definitions[0].name").value("Dataset search"))
                .andExpect(jsonPath("$.tools.definitions[0].category").value("Search"))
                .andExpect(jsonPath("$.tools.definitions[0].userGroups[0]").value("Everybody"))
                .andExpect(jsonPath("$.tools.definitions[0].tenants[0]").value("mytenant"))
                .andExpect(jsonPath("$.tools.definitions[0].id").doesNotExist())
                .andExpect(jsonPath("$.types.definitions.length()").value(2))
                .andExpect(jsonPath("$.validationSchemas.length()").value(1));
    }

    private static final String DEVICE = "https://example.org/Device";
    private static final String PERSON = "https://example.org/Person";
    private static final String UNSPECIFIED = "https://example.org/Unspecified";
    private static final String NAME = "https://schema.org/name";
    private static final String OWNER = "https://example.org/owner";

    /**
     * A device (specified, with a property specified for it) owned by a person (only its property is specified) - and a
     * type without any specification. The name is specified globally.
     */
    @SuppressWarnings("unchecked")
    private void mockTypes() {
        Page<TypeInformation> page = Mockito.mock(Page.class);
        when(page.allItems()).thenAnswer(invocation -> Stream.of(type(DEVICE, NAME, OWNER, FieldCache.IDENTIFIER), type(PERSON, NAME),
                type(UNSPECIFIED, NAME)));
        when(types.list(any(TypeListOptions.class))).thenReturn(page);
        when(types.getSpecification(anyString())).thenReturn(new TypeSpecification(null, null, null, null, null, false));
        when(types.getSpecification(DEVICE)).thenReturn(new TypeSpecification("Device", null, "#ff0000", NAME, List.of(NAME), false));
        when(properties.get(anyString())).thenReturn(Optional.empty());
        when(properties.get(NAME)).thenReturn(Optional.of(new PropertySpecification("Name", null, null, null, null, null, null, null)));
        when(properties.getForType(anyString(), anyString())).thenReturn(Optional.empty());
        when(properties.getForType(OWNER, DEVICE)).thenReturn(Optional.of(new PropertySpecification("Owner", "Owned devices",
                List.of(PERSON), null, null, null, true, 2)));
        when(properties.getForType(NAME, PERSON)).thenReturn(Optional.of(new PropertySpecification(null, null, null, null, null, null, null, 1)));
        // The core provides a specification with null values only if it is empty
        when(properties.getForType(NAME, UNSPECIFIED)).thenReturn(Optional.of(new PropertySpecification(null, null, null, null, null, null, null, null)));
        when(types.listValidationSchemas(anyString())).thenReturn(List.of());
        when(types.listValidationSchemas(DEVICE)).thenReturn(List.of(new ValidationSchema("strict", Map.of("required", List.of(NAME)))));
    }

    private static TypeInformation type(String identifier, String... propertyIdentifiers) {
        return new TypeInformation(identifier, null, null, null, null, null, null, null, Stream.of(propertyIdentifiers)
                .map(property -> new Property(property, null, null, null, null, null, null, null, null, null)).toList(), null);
    }

    @Test
    void exportContainsTheSpecifiedTypesAndTheirValidationSchemas() throws Exception {
        mockTypes();

        mockMvc.perform(get("/admin/settings/export").param("sections", "types", "validationSchemas")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                // Types without any specification are left out
                .andExpect(jsonPath("$.types.definitions.length()").value(2))
                .andExpect(jsonPath("$.types.definitions[0].identifier").value(DEVICE))
                .andExpect(jsonPath("$.types.definitions[0].specification.name").value("Device"))
                .andExpect(jsonPath("$.types.definitions[0].specification.searchableProperties[0]").value(NAME))
                // The identifiers of the instances are no property of the model
                .andExpect(jsonPath("$.types.definitions[0].properties.length()").value(1))
                .andExpect(jsonPath("$.types.definitions[0].properties[0].identifier").value(OWNER))
                .andExpect(jsonPath("$.types.definitions[0].properties[0].specification.targetTypes[0]").value(PERSON))
                .andExpect(jsonPath("$.types.definitions[0].properties[0].specification.orderNumber").value(2))
                .andExpect(jsonPath("$.types.definitions[1].identifier").value(PERSON))
                .andExpect(jsonPath("$.types.definitions[1].specification").doesNotExist())
                .andExpect(jsonPath("$.types.definitions[1].properties[0].identifier").value(NAME))
                // Properties shared by several types are specified globally once
                .andExpect(jsonPath("$.types.properties.length()").value(1))
                .andExpect(jsonPath("$.types.properties[0].identifier").value(NAME))
                .andExpect(jsonPath("$.types.properties[0].specification.name").value("Name"))
                .andExpect(jsonPath("$.validationSchemas.length()").value(1))
                .andExpect(jsonPath("$.validationSchemas[0].type").value(DEVICE))
                .andExpect(jsonPath("$.validationSchemas[0].name").value("strict"))
                .andExpect(jsonPath("$.validationSchemas[0].schema.required[0]").value(NAME))
                .andExpect(jsonPath("$.tools").doesNotExist());
        verify(properties).get(NAME);
        verifyNoInteractions(userGroups);
    }

    @Test
    void importOfTheTypesAndTheirValidationSchemas() throws Exception {
        Mockito.doThrow(new MarmotGraphApiException(403, "Forbidden", null, null)).when(types)
                .createOrUpdateValidationSchema(eq(PERSON), anyString(), any());
        Mockito.doThrow(new MarmotGraphApiException(400, "Invalid", null, null)).when(properties)
                .defineForType(eq("https://example.org/broken"), eq(PERSON), any());
        TypeSpecification device = new TypeSpecification("Device", null, "#ff0000", NAME, List.of(NAME), false);
        PropertySpecification owner = new PropertySpecification("Owner", null, List.of(PERSON), null, null, null, true, 2);

        mockMvc.perform(post("/admin/settings/import").header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"format": "marmotgraph-suite-settings", "version": 2,
                                 "types": {
                                   "definitions": [
                                     {"identifier": "%1$s", "specification": {"name": "Device", "color": "#ff0000", "labelProperty": "%3$s",
                                      "searchableProperties": ["%3$s"], "embeddedOnly": false},
                                      "properties": [{"identifier": "%4$s", "specification": {"name": "Owner", "targetTypes": ["%2$s"],
                                       "required": true, "orderNumber": 2}}]},
                                     {"identifier": "%2$s", "properties": [{"identifier": "https://example.org/broken", "specification": {"name": "Broken"}},
                                      {"identifier": "%3$s", "specification": {"orderNumber": 1}}]}
                                   ],
                                   "properties": [{"identifier": "%3$s", "specification": {"name": "Name"}}]
                                 },
                                 "validationSchemas": [{"type": "%1$s", "name": "strict", "schema": {"required": ["%3$s"]}},
                                   {"type": "%2$s", "name": "strict", "schema": {}}]}
                                """.formatted(DEVICE, PERSON, NAME, OWNER)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(5))
                .andExpect(jsonPath("$[0].section").value("types"))
                .andExpect(jsonPath("$[0].item").value("Property " + NAME))
                .andExpect(jsonPath("$[0].error").doesNotExist())
                .andExpect(jsonPath("$[1].item").value(DEVICE))
                .andExpect(jsonPath("$[1].error").doesNotExist())
                // The other properties of a type are imported even if one fails
                .andExpect(jsonPath("$[2].item").value(PERSON))
                .andExpect(jsonPath("$[2].error").value("Properties not imported - https://example.org/broken: Invalid (400)"))
                .andExpect(jsonPath("$[3].section").value("validationSchemas"))
                .andExpect(jsonPath("$[3].item").value("strict (" + DEVICE + ")"))
                .andExpect(jsonPath("$[3].error").doesNotExist())
                .andExpect(jsonPath("$[4].error").value("Forbidden (403)"));

        var order = inOrder(types, properties);
        order.verify(properties).define(NAME, new PropertySpecification("Name", null, null, null, null, null, null, null));
        order.verify(types).createOrUpdateSpecification(DEVICE, device);
        order.verify(properties).defineForType(OWNER, DEVICE, owner);
        order.verify(properties).defineForType(NAME, PERSON, new PropertySpecification(null, null, null, null, null, null, null, 1));
        order.verify(types).createOrUpdateValidationSchema(DEVICE, "strict", Map.of("required", List.of(NAME)));
        // A type is only specified if the export contains its specification
        verify(types, never()).createOrUpdateSpecification(eq(PERSON), any());
    }

    @Test
    void exportContainsTheSelectedSectionsOnly() throws Exception {
        when(tools.listCategories()).thenReturn(List.of());
        when(tools.listDefinitions()).thenReturn(List.of());

        mockMvc.perform(get("/admin/settings/export").param("sections", "tools").header(HttpHeaders.AUTHORIZATION, "Bearer theToken"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tools.categories.length()").value(0))
                .andExpect(jsonPath("$.spaces").doesNotExist())
                .andExpect(jsonPath("$.permissions").doesNotExist())
                .andExpect(jsonPath("$.tenants").doesNotExist())
                .andExpect(jsonPath("$.userGroups").doesNotExist())
                .andExpect(jsonPath("$.types").doesNotExist())
                .andExpect(jsonPath("$.validationSchemas").doesNotExist());
        // Without tools referring to user groups, they aren't even read
        verifyNoInteractions(spaces, setup, tenants, userGroups, types, properties);
    }

    @Test
    void importAppliesTheSettingsInTheOrderOfTheirDependencies() throws Exception {
        String png = Base64.getEncoder().encodeToString(PNG);
        when(tools.listCategories()).thenReturn(List.of(new ToolCategory(SEARCH, "Search", null)));
        UUID dashboards = UUID.randomUUID();
        when(tools.createCategory("Dashboards", null)).thenReturn(new ToolCategory(dashboards, "Dashboards", null));
        when(tools.updateCategory(SEARCH, "Search", "<svg/>")).thenReturn(new ToolCategory(SEARCH, "Search", "<svg/>"));
        when(tools.listDefinitions()).thenReturn(List.of(new ToolDefinition(DATASET_SEARCH, "Dataset search", null,
                new Tool.CategoryReference(SEARCH, "Search"), "https://old.example.org", List.of(EVERYBODY), null)));
        when(tools.update(eq(DATASET_SEARCH), any())).thenReturn(new ToolDefinition(DATASET_SEARCH, "Dataset search", null, null, null, null, null));
        when(tools.create(any())).thenReturn(new ToolDefinition(UUID.randomUUID(), "Overview", null, null, null, null, null));
        when(setup.addUserGroups(eq(RoleMapping.OWNER), eq("project"), any())).thenReturn(new RoleDefinition(RoleMapping.OWNER, "project", List.of(OWNERS)));
        // "everybody" exists already (with another case) - "Owners" is created by the import
        UserGroup everybody = new UserGroup(EVERYBODY, "everybody", null, Map.of("authenticated", true));
        UserGroup owners = new UserGroup(OWNERS, "Owners", null, Map.of("email", "owner@example.org"));
        when(userGroups.list()).thenReturn(List.of(everybody), List.of(everybody, owners));
        when(userGroups.update(eq(EVERYBODY), any())).thenReturn(everybody);
        when(userGroups.create(any())).thenReturn(owners);

        String document = """
                {
                  "format": "marmotgraph-suite-settings",
                  "version": 2,
                  "userGroups": [
                    {"name": "Everybody", "claims": {"authenticated": true}},
                    {"name": "Owners", "claims": {"email": "owner@example.org"}}
                  ],
                  "spaces": [{"identifier": "project", "autoRelease": true, "clientSpace": false, "deferCache": false}],
                  "permissions": [
                    {"space": "project", "role": "owner", "userGroups": ["owners"]},
                    {"role": "unknown", "userGroups": ["Owners"]},
                    {"role": "admin", "userGroups": ["Missing"]}
                  ],
                  "tenants": [{"name": "mytenant", "title": "My Tenant", "login": {"localLogin": false, "identityProviders": [{"alias": "github"}]},
                    "visibility": ["Everybody"],
                    "theme": {"font": {"fontFamily": "Inter"}, "variables": {"colors": {"accent": "#3a6b20"}, "sizes": {"radiusCard": "4px"}}, "customCss": ".a {}"},
                    "images": [{"image": "logo", "darkMode": false, "contentType": "image/png", "data": "%s"},
                               {"image": "background", "darkMode": true, "contentType": "image/png", "data": "%s"}],
                    "spaceRestriction": ["project"]}],
                  "tools": {
                    "categories": [{"name": "Search", "icon": "<svg/>"}, {"name": "Dashboards"}],
                    "definitions": [
                      {"name": "Dataset search", "category": "Search", "endpoint": "https://search.example.org", "userGroups": ["Everybody"]},
                      {"name": "Overview", "category": "Dashboards", "endpoint": "https://overview.example.org", "userGroups": ["Owners"],
                       "tenants": ["mytenant"]},
                      {"name": "Orphan", "category": "Missing", "endpoint": "https://orphan.example.org", "userGroups": ["Owners"]}
                    ]
                  }
                }
                """.formatted(png, png);

        mockMvc.perform(post("/admin/settings/import").header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content(document))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(12))
                .andExpect(jsonPath("$[0].section").value("userGroups"))
                .andExpect(jsonPath("$[0].error").doesNotExist())
                .andExpect(jsonPath("$[1].section").value("userGroups"))
                .andExpect(jsonPath("$[2].section").value("spaces"))
                .andExpect(jsonPath("$[3].section").value("tenants"))
                .andExpect(jsonPath("$[3].error").doesNotExist())
                .andExpect(jsonPath("$[4].item").value("owner (project)"))
                .andExpect(jsonPath("$[4].error").doesNotExist())
                .andExpect(jsonPath("$[5].item").value("unknown (global)"))
                .andExpect(jsonPath("$[5].error").value("Unknown role \"unknown\""))
                .andExpect(jsonPath("$[6].item").value("admin (global)"))
                .andExpect(jsonPath("$[6].error").value("The user group \"Missing\" doesn't exist"))
                .andExpect(jsonPath("$[7].item").value("Category Search"))
                .andExpect(jsonPath("$[8].item").value("Category Dashboards"))
                .andExpect(jsonPath("$[9].error").doesNotExist())
                .andExpect(jsonPath("$[10].error").doesNotExist())
                .andExpect(jsonPath("$[11].item").value("Orphan"))
                .andExpect(jsonPath("$[11].error").value("The category \"Missing\" doesn't exist"));

        // User groups are matched by their name, ignoring the case
        verify(userGroups).update(EVERYBODY, new UserGroupSpecification("Everybody", null, Map.of("authenticated", true)));
        var order = inOrder(userGroups, tenants, spaces, setup, tools);
        order.verify(userGroups).create(new UserGroupSpecification("Owners", null, Map.of("email", "owner@example.org")));
        // The spaces have to exist before a tenant can be restricted to them
        order.verify(spaces).createOrUpdateSpecification(eq("project"), any());
        order.verify(tenants).define(eq("mytenant"), argThat(definition -> definition.login().equals(new LoginConfiguration(false,
                List.of(new LoginConfiguration.IdentityProvider("github", null)))) && definition.visibility().equals(List.of(EVERYBODY))));
        order.verify(tenants).setFont(eq("mytenant"), any());
        order.verify(tenants).setThemeVariables("mytenant", ThemeVariables.builder()
                .colors(ThemeVariables.Colors.builder().accent("#3a6b20").build())
                .sizes(ThemeVariables.Sizes.builder().radiusCard("4px").build()).build());
        order.verify(tenants).setCustomCss("mytenant", ".a {}");
        order.verify(tenants).setLogo("mytenant", PNG, "logo.png", "image/png", false);
        // Background images of older exports are skipped - the core doesn't support them anymore
        verify(tenants).setLogo(anyString(), any(), anyString(), anyString(), anyBoolean());
        order.verify(tenants).setSpaceRestriction("mytenant", List.of("project"));
        order.verify(setup).addUserGroups(RoleMapping.OWNER, "project", List.of(OWNERS));
        order.verify(tools).updateCategory(SEARCH, "Search", "<svg/>");
        order.verify(tools).createCategory("Dashboards", null);
        // Existing tools are matched by their name - tools without tenants are listed in all of them
        verify(tools).update(DATASET_SEARCH, new ToolSpecification("Dataset search", null, SEARCH, "https://search.example.org",
                List.of(EVERYBODY)));
        verify(tools).create(new ToolSpecification("Overview", null, dashboards, "https://overview.example.org", List.of(OWNERS),
                List.of("mytenant")));
    }

    @Test
    void importOfTheSelectedSectionsOnly() throws Exception {
        mockMvc.perform(post("/admin/settings/import").param("sections", "spaces").header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"format": "marmotgraph-suite-settings", "version": 2,
                                 "spaces": [{"identifier": "project", "autoRelease": false, "clientSpace": true, "deferCache": false}],
                                 "permissions": [{"role": "admin", "userGroups": ["Admins"]}]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
        verify(spaces).createOrUpdateSpecification("project", new SpaceSpecification(null, null, false, true, false));
        verifyNoInteractions(setup, userGroups);
    }

    @Test
    void failuresOfTheCoreAreReportedPerSetting() throws Exception {
        Mockito.doThrow(new MarmotGraphApiException(403, "Forbidden", null, null)).when(tenants).define(eq("mytenant"), any());

        mockMvc.perform(post("/admin/settings/import").header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"format": "marmotgraph-suite-settings", "version": 2,
                                 "tenants": [{"name": "mytenant"}, {"name": "default"}, {"name": "invalid name"}]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].error").value("Forbidden (403)"))
                .andExpect(jsonPath("$[1].error").doesNotExist())
                .andExpect(jsonPath("$[2].error").exists());
        // The default tenant can be modified as well - an existing restriction is kept if the export doesn't contain one
        verify(tenants).define(eq("default"), any());
        verify(tenants, never()).removeSpaceRestriction(anyString());
        verify(tenants, never()).setSpaceRestriction(anyString(), any());
    }

    @Test
    void documentsOfAnotherFormatOrAnotherVersionAreRejected() throws Exception {
        mockMvc.perform(post("/admin/settings/import").header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"spaces\": []}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/admin/settings/import").header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"format\": \"marmotgraph-suite-settings\", \"version\": 3}"))
                .andExpect(status().isBadRequest());
        // Version 1 contained claim patterns instead of user groups
        mockMvc.perform(post("/admin/settings/import").header(HttpHeaders.AUTHORIZATION, "Bearer theToken")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"format\": \"marmotgraph-suite-settings\", \"version\": 1, \"spaces\": []}"))
                .andExpect(status().isBadRequest())
                .andExpect(status().reason(org.hamcrest.Matchers.containsString("predates the user groups")));
        verifyNoInteractions(spaces, setup, tenants, tools, userGroups);
    }

    @Test
    void contentTypeIsDerivedFromTheContent() {
        assertEquals("image/png", SettingsTransfer.contentType(PNG));
        assertEquals("image/jpeg", SettingsTransfer.contentType(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0}));
        assertEquals("image/x-icon", SettingsTransfer.contentType(new byte[]{0, 0, 1, 0, 1}));
        assertEquals("image/svg+xml", SettingsTransfer.contentType("<?xml version=\"1.0\"?><svg/>".getBytes(StandardCharsets.UTF_8)));
        assertEquals("application/octet-stream", SettingsTransfer.contentType(new byte[]{1, 2}));
    }

}
