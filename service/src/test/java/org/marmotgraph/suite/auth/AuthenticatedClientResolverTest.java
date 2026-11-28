package org.marmotgraph.suite.auth;

import org.junit.jupiter.api.Test;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.mockito.Mockito;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.ServletWebRequest;

import java.lang.reflect.Method;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuthenticatedClientResolverTest {

    @Test
    void userKeyIsTheSha256OfTheToken() {
        assertEquals("9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08", AuthenticatedClientResolver.userKey("test"));
        assertNotEquals(AuthenticatedClientResolver.userKey("test"), AuthenticatedClientResolver.userKey("other"));
    }


    @Test
    void theDefaultTenantIsNotPassedOn() {
        assertNull(AuthenticatedClientResolver.coreTenant(null));
        assertNull(AuthenticatedClientResolver.coreTenant(" "));
        assertNull(AuthenticatedClientResolver.coreTenant("default"));
        assertEquals("acme", AuthenticatedClientResolver.coreTenant(" acme "));
    }

    @Test
    void clientsWorkWithinTheTenantOfTheSuite() throws Exception {
        MarmotGraphClient client = Mockito.mock(MarmotGraphClient.class);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        MarmotGraphClient tenantClient = Mockito.mock(MarmotGraphClient.class);
        when(client.withToken("theToken")).thenReturn(userClient);
        when(userClient.withTenant("acme")).thenReturn(tenantClient);
        AuthenticatedClientResolver resolver = new AuthenticatedClientResolver(client, "acme");

        assertSame(tenantClient, resolve(resolver, Controller.class));
        assertSame(userClient, resolve(resolver, AdminController.class));
    }

    @Test
    void clientsOfTheDefaultTenantWorkWithoutTenant() throws Exception {
        MarmotGraphClient client = Mockito.mock(MarmotGraphClient.class);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        when(client.withToken("theToken")).thenReturn(userClient);

        assertSame(userClient, resolve(new AuthenticatedClientResolver(client, "default"), Controller.class));
        verify(userClient, never()).withTenant(any());
    }

    private static Object resolve(AuthenticatedClientResolver resolver, Class<?> controller) throws Exception {
        Method method = controller.getDeclaredMethod("handle", MarmotGraphClient.class);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer theToken");
        return resolver.resolveArgument(new MethodParameter(method, 0), null, new ServletWebRequest(request), null);
    }

    static class Controller {
        @SuppressWarnings("unused")
        void handle(@AuthenticatedClient MarmotGraphClient client) {
        }
    }

    @AcrossTenants
    static class AdminController {
        @SuppressWarnings("unused")
        void handle(@AuthenticatedClient MarmotGraphClient client) {
        }
    }

}
