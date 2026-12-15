package org.marmotgraph.suite.cache;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.MarmotGraphException;
import org.marmotgraph.sdk.model.TenantDefinition;
import org.marmotgraph.sdk.resources.TenantsResource;
import org.mockito.Mockito;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ThemeCacheTest {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 1};

    @TempDir
    Path directory;

    private final MutableClock clock = new MutableClock();
    private final MarmotGraphClient client = Mockito.mock(MarmotGraphClient.class);
    private final TenantsResource tenants = Mockito.mock(TenantsResource.class);

    @BeforeEach
    void setUp() {
        when(client.tenants()).thenReturn(tenants);
    }

    private ThemeCache cache() {
        return new ThemeCache(client, directory, Duration.ofSeconds(60), clock);
    }

    private static String text(Optional<byte[]> content) {
        return new String(content.orElseThrow(), StandardCharsets.UTF_8);
    }

    @Test
    void resourcesAreFetchedOncePerRefreshInterval() {
        when(tenants.getCss("acme")).thenReturn(":root { --mg-accent: red; }", ":root { --mg-accent: blue; }");
        ThemeCache cache = cache();

        assertEquals(":root { --mg-accent: red; }", text(cache.get("acme", ThemeCache.Resource.CSS)));
        clock.advance(Duration.ofSeconds(30));
        assertEquals(":root { --mg-accent: red; }", text(cache.get("acme", ThemeCache.Resource.CSS)));
        clock.advance(Duration.ofSeconds(31));
        assertEquals(":root { --mg-accent: blue; }", text(cache.get("acme", ThemeCache.Resource.CSS)));

        verify(tenants, times(2)).getCss("acme");
    }

    @Test
    void theTitleAndCopyrightAreTakenFromTheDefinitionOfTheTenant() {
        when(tenants.get("acme")).thenReturn(new TenantDefinition("ACME", null, "© ACME", null, null, null));
        when(tenants.get("blank")).thenReturn(new TenantDefinition(" ", null, null, null, null, null));
        ThemeCache cache = cache();

        assertEquals("ACME", text(cache.get("acme", ThemeCache.Resource.TITLE)));
        assertEquals("© ACME", text(cache.get("acme", ThemeCache.Resource.COPYRIGHT)));
        assertTrue(cache.get("blank", ThemeCache.Resource.TITLE).isEmpty());
        assertTrue(cache.get("blank", ThemeCache.Resource.COPYRIGHT).isEmpty());
    }

    @Test
    void theLastKnownResourcesAreServedFromDiskWhileTheCoreIsUnreachable() {
        when(tenants.getCss("acme")).thenReturn(":root {}");
        when(tenants.getLogo("acme", false)).thenReturn(Optional.of(PNG));
        cache().get("acme", ThemeCache.Resource.CSS);
        cache().get("acme", ThemeCache.Resource.LOGO_BRIGHT);

        // E.g. after a restart of the suite
        when(tenants.getCss(anyString())).thenThrow(new MarmotGraphException("Connection refused"));
        when(tenants.getLogo(anyString(), anyBoolean())).thenThrow(new MarmotGraphException("Connection refused"));
        ThemeCache restarted = cache();

        assertEquals(":root {}", text(restarted.get("acme", ThemeCache.Resource.CSS)));
        assertArrayEquals(PNG, restarted.get("acme", ThemeCache.Resource.LOGO_BRIGHT).orElseThrow());
        // The core isn't asked again before the refresh interval has passed
        restarted.get("acme", ThemeCache.Resource.CSS);
        verify(tenants, times(2)).getCss("acme");
    }

    @Test
    void tenantsWithoutCachedResourcesFallBackToTheDefaultTenantWhileTheCoreIsUnreachable() {
        when(tenants.getCss("default")).thenReturn(":root { --mg-accent: default; }");
        ThemeCache cache = cache();
        cache.get("default", ThemeCache.Resource.CSS);

        when(tenants.getCss("acme")).thenThrow(new MarmotGraphException("Connection refused"));

        assertEquals(":root { --mg-accent: default; }", text(cache.get("acme", ThemeCache.Resource.CSS)));
    }

    @Test
    void nothingIsProvidedIfNeitherTheCoreNorTheCacheHasIt() {
        when(tenants.getCss(anyString())).thenThrow(new MarmotGraphException("Connection refused"));

        assertTrue(cache().get("default", ThemeCache.Resource.CSS).isEmpty());
        assertTrue(cache().get("acme", ThemeCache.Resource.CSS).isEmpty());
    }

    @Test
    void anImageWhichIsRemovedIsRemovedFromDiskAsWell() {
        when(tenants.getFavicon("acme")).thenReturn(Optional.of(PNG), Optional.empty());
        ThemeCache cache = cache();
        cache.get("acme", ThemeCache.Resource.FAVICON);
        assertTrue(Files.exists(directory.resolve("acme").resolve("favicon")));

        cache.invalidateAll();

        assertTrue(cache.get("acme", ThemeCache.Resource.FAVICON).isEmpty());
        assertFalse(Files.exists(directory.resolve("acme").resolve("favicon")));
    }

    @Test
    void invalidatedResourcesAreRefreshedWithTheNextRequest() {
        when(tenants.getCss("acme")).thenReturn("a", "b");
        ThemeCache cache = cache();
        cache.get("acme", ThemeCache.Resource.CSS);

        cache.invalidateAll();

        assertEquals("b", text(cache.get("acme", ThemeCache.Resource.CSS)));
    }

    @Test
    void theNumberOfCachedTenantsIsLimited() throws IOException {
        when(tenants.getCss(anyString())).thenReturn(":root {}");
        ThemeCache cache = cache();
        for (int i = 0; i < ThemeCache.MAX_TENANTS + 5; i++) {
            cache.get("tenant" + i, ThemeCache.Resource.CSS);
        }

        try (Stream<Path> files = Files.list(directory)) {
            assertEquals(ThemeCache.MAX_TENANTS, files.count());
        }
    }

    @Test
    void namesWhichCouldLeaveTheDirectoryAreRejected() {
        assertThrows(IllegalArgumentException.class, () -> cache().get("../etc", ThemeCache.Resource.CSS));
    }

    private static class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-12-14T10:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

}
