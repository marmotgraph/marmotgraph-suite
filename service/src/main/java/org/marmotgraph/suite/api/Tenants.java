package org.marmotgraph.suite.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.ColorScheme;
import org.marmotgraph.sdk.model.LoginConfiguration;
import org.marmotgraph.sdk.model.SpaceInformation;
import org.marmotgraph.sdk.resources.SpaceListOptions;
import org.marmotgraph.suite.auth.AcrossTenants;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Manages the tenants of the MarmotGraph core (their definition and theme) - on behalf of the user who issued the
 * request (who needs the rights to manage tenants in the core for the modifications).
 * <p>
 * The core doesn't provide the font and colors of a tenant individually but only the stylesheet generated from them -
 * they are therefore parsed from this stylesheet (see {@link #theme(String)}).
 */
@AcrossTenants
@RestController
@RequestMapping("/admin/tenants")
public class Tenants {

    /**
     * The tenant which is provided by the core as fallback for whatever another tenant doesn't define - it can be
     * modified like any other tenant but always covers all spaces (it can not be restricted).
     */
    static final String DEFAULT_TENANT = "default";

    private static final Pattern TENANT_NAME = Pattern.compile("[A-Za-z0-9_-]+");
    private static final Pattern FONT_URL = Pattern.compile("@import\\s+url\\(([^)]*)\\)\\s*;");
    private static final Pattern FONT_FAMILY = Pattern.compile("font-family\\s*:([^;]*);");
    private static final Pattern CSS_VARIABLE = Pattern.compile("(--[\\w-]+)\\s*:([^;]*);");
    private static final String COLORS_BLOCK = ":root {";

    /**
     * The color scheme of the core (group -> color -> CSS variable of the generated stylesheet) - in the order of display.
     */
    static final Map<String, Map<String, String>> COLOR_VARIABLES = new LinkedHashMap<>();

    static {
        COLOR_VARIABLES.put("brandColors", colors("primary", "--brand-primary", "secondary", "--brand-secondary", "tertiary", "--brand-tertiary"));
        COLOR_VARIABLES.put("greys", colors("grey200", "--grey-200", "grey300", "--grey-300", "grey400", "--grey-400", "grey500", "--grey-500",
                "grey600", "--grey-600", "grey700", "--grey-700", "grey800", "--grey-800", "grey900", "--grey-900"));
        COLOR_VARIABLES.put("blacks", colors("black05", "--black-05", "black06", "--black-06", "black07", "--black-07", "black08", "--black-08",
                "black09", "--black-09", "black10", "--black-10"));
        COLOR_VARIABLES.put("stateColors", colors("warning", "--state-warning", "info", "--state-info", "success", "--state-success", "error", "--state-error"));
        COLOR_VARIABLES.put("linkColors", colors("defaultColor", "--link-default", "activeColor", "--link-active", "visitedColor", "--link-visited",
                "disabledColor", "--link-disabled", "hoverColor", "--link-hover"));
    }

    /**
     * The core (currently) misspells the variable of the secondary brand color - both spellings are accepted.
     */
    private static final Map<String, String> VARIABLE_ALIASES = Map.of("--brand-seconday", "--brand-secondary");

    public enum Image {logo, background, favicon}

    /**
     * @param login      how the login page of the tenant offers to log in - null for the one of the default tenant
     * @param visibility the ids of the user groups whose users get the tenant listed - null if it is listed to everybody
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record TenantDefinition(String title, String contactEmail, String copyright, Login login, List<UUID> visibility) {

        public TenantDefinition(String title, String contactEmail, String copyright) {
            this(title, contactEmail, copyright, null, null);
        }
    }

    /**
     * What the login page of the tenant offers (presentation only - Keycloak still accepts every login of the realm).
     *
     * @param localLogin        whether the username / password form is offered - null for true
     * @param identityProviders the aliases of the identity providers of Keycloak offered (in this order) - null for all of the realm
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Login(Boolean localLogin, List<IdentityProvider> identityProviders) {
    }

    /**
     * @param icon a self-contained SVG document - null for the icon of Keycloak
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record IdentityProvider(String alias, String icon) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Font(String url, String fontFamily) {
    }

    /**
     * The customizations of a tenant - the colors are grouped as in the color scheme of the core (see {@link #COLOR_VARIABLES}).
     */
    public record Theme(Font font, Map<String, Map<String, String>> colors, String customCss) {
    }

    /**
     * @param css      the resulting stylesheet of the tenant as provided by the core (generated from its theme)
     * @param defaultTenant true for the default tenant - the fallback of the other tenants, which can not be restricted to spaces
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Tenant(String name, String title, String contactEmail, String copyright, Login login, List<UUID> visibility,
                         String idNamespace, Theme theme, String css, boolean defaultTenant) {
    }

    /**
     * @param spaces           the spaces the tenant is restricted to (possibly none) - null if it isn't restricted (covers all spaces)
     * @param assignableSpaces the spaces the tenant can be restricted to - all spaces except the private ones (which are
     *                         part of every tenant). Only provided when reading the restriction.
     */
    public record SpaceRestriction(List<String> spaces, @JsonInclude(JsonInclude.Include.NON_NULL) List<String> assignableSpaces) {

        public SpaceRestriction(List<String> spaces) {
            this(spaces, null);
        }
    }

    /**
     * The prefix of the (internal) names of the private spaces of the users - the one of the user is exposed as
     * {@link Queries#PRIVATE_SPACE}.
     */
    private static final String PRIVATE_SPACE_PREFIX = "private-";

    @GetMapping
    public List<String> list(@AuthenticatedClient MarmotGraphClient client) {
        return client.tenants().list();
    }

    /**
     * The definition and theme of the tenant - the core falls back to its defaults for anything not defined (yet).
     */
    @GetMapping("/{name}")
    public Tenant get(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name) {
        validateName(name);
        org.marmotgraph.sdk.model.TenantDefinition definition = client.tenants().get(name);
        String css = client.tenants().getCss(name);
        return new Tenant(name, definition.title(), definition.contactEmail(), definition.copyright(), login(definition.login()),
                visibility(definition.visibility()), definition.idNamespace(), theme(css), css, DEFAULT_TENANT.equals(name));
    }

    /**
     * Creates the tenant - or updates its definition if it already exists. The definition is replaced as a whole - a
     * login configuration or visibility which isn't sent is removed.
     */
    @PutMapping("/{name}")
    public void define(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name, @RequestBody TenantDefinition definition) {
        validateName(name);
        if (definition.visibility() != null && definition.visibility().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The visibility needs at least one user group - leave it out to list the tenant to everybody");
        }
        client.tenants().define(name, new org.marmotgraph.sdk.model.TenantDefinition(definition.title(), definition.contactEmail(),
                definition.copyright(), loginConfiguration(definition.login()), definition.visibility()));
    }

    /**
     * Removes the tenant with its theme and its space restriction - users who worked within it are switched to another
     * tenant listed to them by the UI. The default tenant can't be removed.
     */
    @DeleteMapping("/{name}")
    public void remove(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name) {
        validateName(name);
        if (DEFAULT_TENANT.equals(name)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The default tenant can't be deleted");
        }
        client.tenants().remove(name);
    }

    @GetMapping("/{name}/spaceRestriction")
    public SpaceRestriction getSpaceRestriction(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name) {
        validateName(name);
        if (DEFAULT_TENANT.equals(name)) {
            return new SpaceRestriction(null);
        }
        List<String> assignable = client.spaces().list(SpaceListOptions.defaults()).allItems().map(SpaceInformation::identifier)
                .filter(space -> !isPrivateSpace(space)).sorted().toList();
        return new SpaceRestriction(spaceRestriction(client, name), assignable);
    }

    /**
     * @return the spaces the tenant is restricted to - null if it covers all spaces (as the default tenant always does)
     */
    List<String> spaceRestriction(MarmotGraphClient client, String name) {
        validateName(name);
        return DEFAULT_TENANT.equals(name) ? null : client.tenants().getSpaceRestriction(name).orElse(null);
    }

    /**
     * Restricts the tenant to the given spaces (replacing the previous restriction) - or lifts the restriction if the
     * spaces are null. The spaces have to exist and the default tenant can not be restricted. Private spaces can't be
     * assigned - the private space of the user is part of every tenant anyway.
     */
    @PutMapping("/{name}/spaceRestriction")
    public void setSpaceRestriction(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name, @RequestBody SpaceRestriction restriction) {
        validateName(name);
        if (restriction.spaces() == null) {
            client.tenants().removeSpaceRestriction(name);
            return;
        }
        if (DEFAULT_TENANT.equals(name)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The default tenant always covers all spaces");
        }
        restriction.spaces().stream().filter(Tenants::isPrivateSpace).findFirst().ifPresent(space -> {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    String.format("The private space \"%s\" can't be assigned - the private space of the user is part of every tenant", space));
        });
        client.tenants().setSpaceRestriction(name, restriction.spaces());
    }

    @DeleteMapping("/{name}/spaceRestriction")
    public void removeSpaceRestriction(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name) {
        validateName(name);
        client.tenants().removeSpaceRestriction(name);
    }

    @PutMapping("/{name}/theme/font")
    public void setFont(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name, @RequestBody Font font) {
        validateName(name);
        client.tenants().setFont(name, new org.marmotgraph.sdk.model.Font(font.url(), font.fontFamily()));
    }

    /**
     * Replaces the color scheme of the tenant - all colors of the scheme are required by the core (see {@link #COLOR_VARIABLES}).
     */
    @PutMapping("/{name}/theme/colors")
    public void setColors(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name,
                          @RequestBody Map<String, Map<String, String>> colors) {
        validateName(name);
        client.tenants().setColors(name, colorScheme(colors));
    }

    @PutMapping(value = "/{name}/theme/customCss", consumes = MediaType.TEXT_PLAIN_VALUE)
    public void setCustomCss(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name, @RequestBody(required = false) String css) {
        validateName(name);
        client.tenants().setCustomCss(name, css != null ? css : "");
    }

    /**
     * Uploads an image of the theme of the tenant - logos and background images are defined for the dark and bright mode
     * individually (the dark mode is ignored for the favicon).
     */
    @PutMapping(value = "/{name}/theme/{image}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public void setImage(@AuthenticatedClient MarmotGraphClient client, @PathVariable String name, @PathVariable Image image,
                         @RequestParam(defaultValue = "true") boolean darkMode, @RequestPart("file") MultipartFile file) throws IOException {
        validateName(name);
        if (file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The uploaded file is empty");
        }
        byte[] content = file.getBytes();
        String filename = file.getOriginalFilename() != null ? file.getOriginalFilename() : image.name();
        String contentType = file.getContentType() != null ? file.getContentType() : MediaType.APPLICATION_OCTET_STREAM_VALUE;
        switch (image) {
            case logo -> client.tenants().setLogo(name, content, filename, contentType, darkMode);
            case background -> client.tenants().setBackground(name, content, filename, contentType, darkMode);
            case favicon -> client.tenants().setFavicon(name, content, filename, contentType);
        }
    }

    /**
     * Parses the stylesheet generated by the core for a tenant - it consists of the font (an optional import and the
     * font family), the colors (as variables of the ":root" block) and the custom CSS (anything after the colors).
     */
    static Theme theme(String css) {
        String content = css != null ? css : "";
        int colorsStart = content.indexOf(COLORS_BLOCK);
        int colorsEnd = colorsStart >= 0 ? content.indexOf('}', colorsStart) : -1;
        String fontPart = colorsStart >= 0 ? content.substring(0, colorsStart) : "";
        String colorsPart = colorsEnd >= 0 ? content.substring(colorsStart, colorsEnd) : "";
        String customCss = colorsEnd >= 0 ? content.substring(colorsEnd + 1).strip() : content.strip();

        Matcher url = FONT_URL.matcher(fontPart);
        Matcher family = FONT_FAMILY.matcher(fontPart);
        Font font = new Font(url.find() ? url.group(1).trim() : null, family.find() ? family.group(1).strip() : null);

        Map<String, String> variables = new LinkedHashMap<>();
        Matcher variable = CSS_VARIABLE.matcher(colorsPart);
        while (variable.find()) {
            variables.put(VARIABLE_ALIASES.getOrDefault(variable.group(1), variable.group(1)), variable.group(2).strip());
        }
        Map<String, Map<String, String>> colors = new LinkedHashMap<>();
        COLOR_VARIABLES.forEach((group, groupVariables) -> {
            Map<String, String> values = new LinkedHashMap<>();
            groupVariables.forEach((color, cssVariable) -> values.put(color, variables.get(cssVariable)));
            colors.put(group, values);
        });
        return new Theme(font, colors, customCss);
    }

    /**
     * Tenant names are used as path segment in the requests to the core - they are therefore restricted to a safe set of
     * characters.
     */
    private static void validateName(String name) {
        if (name == null || !TENANT_NAME.matcher(name).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tenant names may only contain letters, digits, \"-\" and \"_\"");
        }
    }

    static boolean isPrivateSpace(String space) {
        return space != null && (space.equals(Queries.PRIVATE_SPACE) || space.startsWith(PRIVATE_SPACE_PREFIX));
    }

    /**
     * The login configuration for the core - null if there is none (the one of the default tenant applies then).
     */
    private static LoginConfiguration loginConfiguration(Login login) {
        if (login == null) {
            return null;
        }
        List<LoginConfiguration.IdentityProvider> providers = null;
        if (login.identityProviders() != null) {
            providers = new ArrayList<>();
            for (IdentityProvider provider : login.identityProviders()) {
                if (provider == null || provider.alias() == null || provider.alias().isBlank()) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Every identity provider needs an alias");
                }
                String icon = provider.icon() != null && !provider.icon().isBlank() ? provider.icon() : null;
                providers.add(new LoginConfiguration.IdentityProvider(provider.alias().strip(), icon));
            }
        }
        return new LoginConfiguration(login.localLogin(), providers);
    }

    /**
     * The login configuration of the definition of the core - null if there is none.
     */
    static Login login(LoginConfiguration login) {
        if (login == null) {
            return null;
        }
        List<IdentityProvider> providers = login.identityProviders() != null ? login.identityProviders().stream()
                .map(provider -> new IdentityProvider(provider.alias(), provider.icon())).toList() : null;
        return new Login(login.localLogin(), providers);
    }

    /**
     * The ids of the user groups of the visibility - null if the tenant is listed to everybody (or the visibility isn't
     * revealed, which the core only does to users with TENANT_MANAGEMENT).
     */
    static List<UUID> visibility(List<UUID> visibility) {
        return visibility == null || visibility.isEmpty() ? null : visibility;
    }

    /**
     * The color scheme for the core - all colors of the scheme are required (see {@link #COLOR_VARIABLES}).
     */
    private static ColorScheme colorScheme(Map<String, Map<String, String>> colors) {
        COLOR_VARIABLES.forEach((group, variables) -> variables.keySet().forEach(color -> color(colors, group, color)));
        return new ColorScheme(
                new ColorScheme.BrandColors(color(colors, "brandColors", "primary"), color(colors, "brandColors", "secondary"),
                        color(colors, "brandColors", "tertiary")),
                new ColorScheme.Greys(color(colors, "greys", "grey200"), color(colors, "greys", "grey300"), color(colors, "greys", "grey400"),
                        color(colors, "greys", "grey500"), color(colors, "greys", "grey600"), color(colors, "greys", "grey700"),
                        color(colors, "greys", "grey800"), color(colors, "greys", "grey900")),
                new ColorScheme.Blacks(color(colors, "blacks", "black05"), color(colors, "blacks", "black06"), color(colors, "blacks", "black07"),
                        color(colors, "blacks", "black08"), color(colors, "blacks", "black09"), color(colors, "blacks", "black10")),
                new ColorScheme.StateColors(color(colors, "stateColors", "warning"), color(colors, "stateColors", "info"),
                        color(colors, "stateColors", "success"), color(colors, "stateColors", "error")),
                new ColorScheme.LinkColors(color(colors, "linkColors", "defaultColor"), color(colors, "linkColors", "activeColor"),
                        color(colors, "linkColors", "visitedColor"), color(colors, "linkColors", "disabledColor"),
                        color(colors, "linkColors", "hoverColor")));
    }

    private static String color(Map<String, Map<String, String>> colors, String group, String color) {
        String value = colors.getOrDefault(group, Map.of()).get(color);
        if (value == null || value.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, String.format("The color %s.%s is missing", group, color));
        }
        return value.trim();
    }

    private static Map<String, String> colors(String... colorsAndVariables) {
        Map<String, String> result = new LinkedHashMap<>();
        for (int i = 0; i < colorsAndVariables.length; i += 2) {
            result.put(colorsAndVariables[i], colorsAndVariables[i + 1]);
        }
        return result;
    }

}
