package org.marmotgraph.suite.api;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.marmotgraph.suite.cache.ThemeCache;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(TenantThemesTest.TestConfig.class)
class TenantThemesTest {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 1};

    @EnableWebMvc
    @Import({TenantThemes.class, ApiExceptionHandler.class})
    static class TestConfig {
        @Bean
        ThemeCache themeCache() {
            return Mockito.mock(ThemeCache.class);
        }
    }

    @Autowired
    private ThemeCache themeCache;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp(@Autowired WebApplicationContext context) {
        Mockito.reset(themeCache);
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void theStylesheetIsServedFromTheCacheAndRevalidatedByItsETag() throws Exception {
        when(themeCache.get("acme", ThemeCache.Resource.CSS)).thenReturn(Optional.of(":root {}".getBytes(StandardCharsets.UTF_8)));

        MvcResult result = mockMvc.perform(get("/tenants/acme/theme/css"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "text/css;charset=UTF-8"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-cache"))
                .andExpect(content().string(":root {}"))
                .andReturn();

        mockMvc.perform(get("/tenants/acme/theme/css").header(HttpHeaders.IF_NONE_MATCH, result.getResponse().getHeader(HttpHeaders.ETAG)))
                .andExpect(status().isNotModified());
    }

    @Test
    void withoutAStylesheetTheSuiteIsUnavailable() throws Exception {
        when(themeCache.get(anyString(), any())).thenReturn(Optional.empty());

        mockMvc.perform(get("/tenants/acme/theme/css")).andExpect(status().isServiceUnavailable());
    }

    @Test
    void imagesAreServedForTheRequestedModeWithoutActiveContent() throws Exception {
        when(themeCache.get("acme", ThemeCache.Resource.LOGO_BRIGHT)).thenReturn(Optional.of(PNG));

        mockMvc.perform(get("/tenants/acme/theme/logo").param("darkMode", "false"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "image/png"))
                .andExpect(header().string("Content-Security-Policy", containsString("sandbox")))
                .andExpect(content().bytes(PNG));
    }

    @Test
    void theDarkModeIsTheDefault() throws Exception {
        when(themeCache.get(anyString(), any())).thenReturn(Optional.empty());

        mockMvc.perform(get("/tenants/acme/theme/logo")).andExpect(status().isNotFound());

        verify(themeCache).get("acme", ThemeCache.Resource.LOGO_DARK);
    }

    @Test
    void theTitleIsServedAsText() throws Exception {
        when(themeCache.get("acme", ThemeCache.Resource.TITLE)).thenReturn(Optional.of("ACME Ä".getBytes(StandardCharsets.UTF_8)));

        mockMvc.perform(get("/tenants/acme/theme/title"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "text/plain;charset=UTF-8"))
                .andExpect(content().string("ACME Ä"));
    }

    @Test
    void theCopyrightNoticeIsServedAsText() throws Exception {
        when(themeCache.get("acme", ThemeCache.Resource.COPYRIGHT)).thenReturn(Optional.of("© ACME".getBytes(StandardCharsets.UTF_8)));

        mockMvc.perform(get("/tenants/acme/theme/copyright"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "text/plain;charset=UTF-8"))
                .andExpect(content().string("© ACME"));
    }

    @Test
    void withoutATitleItIsNotFound() throws Exception {
        when(themeCache.get(anyString(), any())).thenReturn(Optional.empty());

        mockMvc.perform(get("/tenants/acme/theme/title")).andExpect(status().isNotFound());
    }

    @Test
    void backgroundImagesAreNotProvidedAnymore() throws Exception {
        mockMvc.perform(get("/tenants/acme/theme/background")).andExpect(status().isNotFound());

        verifyNoInteractions(themeCache);
    }

    @Test
    void invalidNamesAreRejected() throws Exception {
        mockMvc.perform(get("/tenants/a.b/theme/favicon")).andExpect(status().isBadRequest());

        verifyNoInteractions(themeCache);
    }

}
