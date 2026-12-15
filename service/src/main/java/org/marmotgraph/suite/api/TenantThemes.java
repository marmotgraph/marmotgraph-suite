package org.marmotgraph.suite.api;

import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import lombok.AllArgsConstructor;
import org.marmotgraph.suite.cache.ThemeCache;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.DigestUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

/**
 * The theme of the tenants (stylesheet, images, title and copyright notice) as provided by the core - served by the suite from its cache (see
 * {@link ThemeCache}) so the UI keeps its style while the core is unreachable. The paths are the ones of the core.
 * Publicly accessible like in the core - the outage page is styled with it as well.
 */
@AllArgsConstructor
@RestController
@RequestMapping("/tenants/{name}/theme")
public class TenantThemes {

    private static final MediaType TEXT_CSS = new MediaType("text", "css", StandardCharsets.UTF_8);
    private static final MediaType TEXT_PLAIN = new MediaType("text", "plain", StandardCharsets.UTF_8);

    private final ThemeCache themeCache;

    @GetMapping("/css")
    @SecurityRequirements
    public ResponseEntity<byte[]> stylesheet(@PathVariable String name, WebRequest request) {
        byte[] css = themeCache(name, ThemeCache.Resource.CSS).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "The stylesheet can't be provided while the core is unreachable"));
        return respond(css, TEXT_CSS, request);
    }

    /**
     * @param darkMode the logo for the dark mode (the default) or the bright one
     */
    @GetMapping("/logo")
    @SecurityRequirements
    public ResponseEntity<byte[]> logo(@PathVariable String name, @RequestParam(defaultValue = "true") boolean darkMode, WebRequest request) {
        return image(name, darkMode ? ThemeCache.Resource.LOGO_DARK : ThemeCache.Resource.LOGO_BRIGHT, request);
    }

    @GetMapping("/favicon")
    @SecurityRequirements
    public ResponseEntity<byte[]> favicon(@PathVariable String name, WebRequest request) {
        return image(name, ThemeCache.Resource.FAVICON, request);
    }

    /** The title of the tenant (the one of the default tenant if it has none) - not found if neither has one. */
    @GetMapping("/title")
    @SecurityRequirements
    public ResponseEntity<byte[]> title(@PathVariable String name, WebRequest request) {
        return text(name, ThemeCache.Resource.TITLE, request);
    }

    /** The copyright notice of the tenant (the one of the default tenant if it has none) - not found if neither has one. */
    @GetMapping("/copyright")
    @SecurityRequirements
    public ResponseEntity<byte[]> copyright(@PathVariable String name, WebRequest request) {
        return text(name, ThemeCache.Resource.COPYRIGHT, request);
    }

    private ResponseEntity<byte[]> text(String name, ThemeCache.Resource resource, WebRequest request) {
        byte[] content = themeCache(name, resource).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return respond(content, TEXT_PLAIN, request);
    }

    private ResponseEntity<byte[]> image(String name, ThemeCache.Resource resource, WebRequest request) {
        // Not found as well if the core is unreachable and the image isn't cached - the UI shows its own one instead
        byte[] content = themeCache(name, resource).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        ResponseEntity<byte[]> response = respond(content, MediaType.parseMediaType(SettingsTransfer.contentType(content)), request);
        // The images are served from the origin of the suite now - an SVG opened directly mustn't run scripts there
        return response == null ? null : ResponseEntity.status(response.getStatusCode()).headers(response.getHeaders())
                .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
                .header("X-Content-Type-Options", "nosniff").body(response.getBody());
    }

    private Optional<byte[]> themeCache(String name, ThemeCache.Resource resource) {
        if (!ThemeCache.isValidName(name)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tenant names may only contain letters, digits, \"-\" and \"_\"");
        }
        return themeCache.get(name, resource);
    }

    /**
     * Browsers revalidate the resources with every load (by their ETag) - a modified theme therefore applies with the
     * next refresh of the cache.
     */
    private static ResponseEntity<byte[]> respond(byte[] content, MediaType type, WebRequest request) {
        String etag = "\"" + DigestUtils.md5DigestAsHex(content) + "\"";
        if (request.checkNotModified(etag)) {
            return null;
        }
        return ResponseEntity.ok().contentType(type).cacheControl(CacheControl.noCache()).eTag(etag).body(content);
    }

}
