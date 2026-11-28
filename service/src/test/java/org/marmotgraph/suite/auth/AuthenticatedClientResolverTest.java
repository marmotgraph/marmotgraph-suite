package org.marmotgraph.suite.auth;

import org.junit.jupiter.api.Test;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.mockito.Mockito;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.server.ResponseStatusException;

import java.lang.reflect.Method;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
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
    void clientsWorkWithinTheTenantSelectedByTheUser() throws Exception {
        MarmotGraphClient client = Mockito.mock(MarmotGraphClient.class);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        MarmotGraphClient acmeClient = Mockito.mock(MarmotGraphClient.class);
        when(client.withToken("theToken")).thenReturn(userClient);
        when(userClient.withTenant("acme")).thenReturn(acmeClient);
        AuthenticatedClientResolver resolver = new AuthenticatedClientResolver(client);

        assertSame(acmeClient, resolve(resolver, Controller.class, " acme "));
        assertSame(userClient, resolve(resolver, AdminController.class, "acme"));
    }

    @Test
    void withoutSelectionOrForTheDefaultTenantNoTenantIsPassedOn() throws Exception {
        MarmotGraphClient client = Mockito.mock(MarmotGraphClient.class);
        MarmotGraphClient userClient = Mockito.mock(MarmotGraphClient.class);
        when(client.withToken("theToken")).thenReturn(userClient);
        AuthenticatedClientResolver resolver = new AuthenticatedClientResolver(client);

        assertSame(userClient, resolve(resolver, Controller.class));
        assertSame(userClient, resolve(resolver, Controller.class, " "));
        assertSame(userClient, resolve(resolver, Controller.class, "default"));
        verify(userClient, never()).withTenant(any());
    }

    @Test
    void invalidTenantNamesAreRejected() {
        ResponseStatusException e = assertThrows(ResponseStatusException.class, () -> AuthenticatedClientResolver.requestedTenant("../acme"));
        assertEquals(400, e.getStatusCode().value());
    }

    @Test
    void userKeysAreSpecificToTheTenant() throws Exception {
        AuthenticatedClientResolver resolver = new AuthenticatedClientResolver(Mockito.mock(MarmotGraphClient.class));
        Method method = Controller.class.getDeclaredMethod("key", String.class);

        Object none = resolver.resolveArgument(new MethodParameter(method, 0), null, request(null), null);
        Object acme = resolver.resolveArgument(new MethodParameter(method, 0), null, request("acme"), null);
        Object defaultTenant = resolver.resolveArgument(new MethodParameter(method, 0), null, request("default"), null);

        assertEquals(AuthenticatedClientResolver.userKey("theToken"), none);
        assertEquals(AuthenticatedClientResolver.userKey("theToken") + ":acme", acme);
        assertEquals(none, defaultTenant);
    }

    private static Object resolve(AuthenticatedClientResolver resolver, Class<?> controller) throws Exception {
        return resolve(resolver, controller, null);
    }

    private static Object resolve(AuthenticatedClientResolver resolver, Class<?> controller, String tenant) throws Exception {
        Method method = controller.getDeclaredMethod("handle", MarmotGraphClient.class);
        return resolver.resolveArgument(new MethodParameter(method, 0), null, request(tenant), null);
    }

    private static ServletWebRequest request(String tenant) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer theToken");
        if (tenant != null) {
            request.addHeader(AuthenticatedClientResolver.TENANT_HEADER, tenant);
        }
        return new ServletWebRequest(request);
    }

    static class Controller {
        @SuppressWarnings("unused")
        void handle(@AuthenticatedClient MarmotGraphClient client) {
        }

        @SuppressWarnings("unused")
        void key(@UserKey String key) {
        }
    }

    @AcrossTenants
    static class AdminController {
        @SuppressWarnings("unused")
        void handle(@AuthenticatedClient MarmotGraphClient client) {
        }
    }

}
