package org.marmotgraph.suite.cache;

import lombok.extern.slf4j.Slf4j;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.resources.TenantsResource;
import org.marmotgraph.suite.configuration.Variables;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * The theme of the tenants as provided by the core - the stylesheet generated from their theme variables, font and
 * custom CSS, their images, their title and copyright notice. The UI is styled with them only. They are refreshed from the core periodically and kept
 * on disk, so the UI keeps the last known theme of a tenant while the core is unreachable - also after a restart of
 * the suite.
 */
@Slf4j
@Component
public class ThemeCache {

    public static final String DEFAULT_TENANT = "default";

    /**
     * The core provides a theme for any name (the one of "default" for unknown tenants) and the themes are public - the
     * number of cached tenants is therefore limited. Others are fetched from the core with every request.
     */
    static final int MAX_TENANTS = 100;

    private static final Pattern TENANT_NAME = Pattern.compile("[A-Za-z0-9_-]+");

    /**
     * The resources of the theme of a tenant - the core falls back to the ones of "default" for those the tenant doesn't
     * define.
     */
    public enum Resource {
        CSS("theme.css", tenants -> name -> Optional.ofNullable(tenants.getCss(name)).map(css -> css.getBytes(StandardCharsets.UTF_8))),
        LOGO_DARK("logo-dark", tenants -> name -> tenants.getLogo(name, true)),
        LOGO_BRIGHT("logo-bright", tenants -> name -> tenants.getLogo(name, false)),
        FAVICON("favicon", tenants -> name -> tenants.getFavicon(name)),
        /** The title of the tenant (part of its public definition) - the browser tab is named after it */
        TITLE("title", tenants -> name -> text(tenants.get(name).title())),
        /** The copyright notice of the tenant (part of its public definition) - shown in the footer of the UI */
        COPYRIGHT("copyright", tenants -> name -> text(tenants.get(name).copyright()));

        private final String fileName;
        private final Function<TenantsResource, Function<String, Optional<byte[]>>> fetch;

        Resource(String fileName, Function<TenantsResource, Function<String, Optional<byte[]>>> fetch) {
            this.fileName = fileName;
            this.fetch = fetch;
        }

        private static Optional<byte[]> text(String value) {
            return Optional.ofNullable(value).filter(v -> !v.isBlank()).map(v -> v.getBytes(StandardCharsets.UTF_8));
        }
    }

    /**
     * @param content   null if the tenant doesn't have the resource (e.g. no logo)
     * @param checkedAt when the resource was last fetched (or tried to be fetched) from the core - null if it was read
     *                  from disk only or has to be refreshed
     */
    private record Entry(byte[] content, Instant checkedAt) {
    }

    private final MarmotGraphClient client;
    private final Path directory;
    private final Duration refreshInterval;
    private final Clock clock;
    private final Map<String, Map<Resource, Entry>> tenants = new ConcurrentHashMap<>();

    @Autowired
    public ThemeCache(MarmotGraphClient client, Variables variables) {
        this(client, Path.of(variables.themeCacheDirectory()), Duration.ofSeconds(variables.assetCacheRefreshInterval()), Clock.systemUTC());
    }

    ThemeCache(MarmotGraphClient client, Path directory, Duration refreshInterval, Clock clock) {
        this.client = client;
        this.directory = directory;
        this.refreshInterval = refreshInterval;
        this.clock = clock;
    }

    public static boolean isValidName(String tenant) {
        return tenant != null && TENANT_NAME.matcher(tenant).matches();
    }

    /**
     * The resource of the theme of the tenant - fetched from the core if it isn't cached or the refresh interval has
     * passed. If the core can't provide it, the last known one is returned (or the one of the default tenant if there
     * is none for the tenant - as the core falls back to it as well).
     *
     * @return empty if the tenant doesn't have the resource - or if neither the core nor the cache can provide it
     */
    public Optional<byte[]> get(String tenant, Resource resource) {
        if (!isValidName(tenant)) {
            throw new IllegalArgumentException("Invalid tenant name");
        }
        Instant now = clock.instant();
        Entry entry = cached(tenant, resource);
        if (entry != null && entry.checkedAt() != null && entry.checkedAt().plus(refreshInterval).isAfter(now)) {
            return Optional.ofNullable(entry.content());
        }
        try {
            byte[] content = resource.fetch.apply(client.tenants()).apply(tenant).orElse(null);
            if (remember(tenant, resource, new Entry(content, now)) && (entry == null || !Arrays.equals(entry.content(), content))) {
                writeToDisk(tenant, resource, content);
            }
            return Optional.ofNullable(content);
        } catch (RuntimeException e) {
            log.warn("The {} of the tenant \"{}\" can't be fetched from the core - using the last known one: {}", resource, tenant, e.getMessage());
        }
        if (entry != null) {
            // The core isn't asked again before the refresh interval has passed
            remember(tenant, resource, new Entry(entry.content(), now));
            return Optional.ofNullable(entry.content());
        }
        if (DEFAULT_TENANT.equals(tenant)) {
            return Optional.empty();
        }
        Entry fallback = cached(DEFAULT_TENANT, resource);
        return fallback != null ? Optional.ofNullable(fallback.content()) : Optional.empty();
    }

    /**
     * Refreshes all resources with their next request (e.g. after a theme has been modified - a change of the default
     * tenant affects all others). The cached ones remain the fallback if the core is unreachable meanwhile.
     */
    public void invalidateAll() {
        tenants.values().forEach(resources -> resources.replaceAll((resource, entry) -> new Entry(entry.content(), null)));
    }

    /**
     * @return the entry in memory or the one on disk - null if neither exists
     */
    private Entry cached(String tenant, Resource resource) {
        Entry entry = tenants.getOrDefault(tenant, Map.of()).get(resource);
        if (entry != null) {
            return entry;
        }
        Path file = file(tenant, resource);
        try {
            return Files.isRegularFile(file) ? new Entry(Files.readAllBytes(file), null) : null;
        } catch (IOException e) {
            log.warn("The cached {} of the tenant \"{}\" can't be read: {}", resource, tenant, e.getMessage());
            return null;
        }
    }

    /**
     * @return false if the entry isn't cached since the maximum number of tenants is reached
     */
    private boolean remember(String tenant, Resource resource, Entry entry) {
        if (!tenants.containsKey(tenant) && tenants.size() >= MAX_TENANTS) {
            return false;
        }
        tenants.computeIfAbsent(tenant, t -> new ConcurrentHashMap<>()).put(resource, entry);
        return true;
    }

    private Path file(String tenant, Resource resource) {
        return directory.resolve(tenant).resolve(resource.fileName);
    }

    /**
     * Writes to a temporary file first so a resource is never read half written. A resource the tenant doesn't have is
     * removed - the one of the default tenant applies to it then, as by the core.
     */
    private void writeToDisk(String tenant, Resource resource, byte[] content) {
        Path file = file(tenant, resource);
        try {
            if (content == null) {
                Files.deleteIfExists(file);
                return;
            }
            Files.createDirectories(file.getParent());
            Path temporary = Files.createTempFile(file.getParent(), resource.fileName, ".tmp");
            Files.write(temporary, content);
            try {
                Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            // The resource is still cached in memory - it just doesn't survive a restart
            log.warn("The {} of the tenant \"{}\" can't be cached in {}: {}", resource, tenant, directory, e.getMessage());
        }
    }

}
