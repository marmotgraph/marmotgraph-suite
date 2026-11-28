package org.marmotgraph.suite.auth;

import lombok.AllArgsConstructor;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.regex.Pattern;

/**
 * Resolves the {@link AuthenticatedClient} parameters by deriving a client with the bearer token of the request from
 * the (unauthenticated) {@link MarmotGraphClient} - the derived client shares the connection pool with it. Also
 * resolves the {@link UserKey} parameters by hashing the bearer token (along with the tenant the user works within).
 * <p>
 * The client works within the tenant the user selected (sent by the UI in the {@value #TENANT_HEADER} header). The core
 * then restricts the read operations to the spaces of the tenant (and the private space of the user) - it rejects a
 * tenant which isn't listed to the user. Without a selection and for "default", nothing is restricted (and no tenant is
 * passed on). Controllers annotated with {@link AcrossTenants} get a client without tenant.
 */
@Component
@AllArgsConstructor
public class AuthenticatedClientResolver implements HandlerMethodArgumentResolver {

    private static final String BEARER_PREFIX = "Bearer ";

    /**
     * The tenant the core falls back to - working within it doesn't restrict anything, so it isn't passed on.
     */
    static final String DEFAULT_TENANT = "default";

    /**
     * The header the UI sends the tenant selected by the user with - the same one the core reads.
     */
    public static final String TENANT_HEADER = "Tenant";

    private static final Pattern TENANT_NAME = Pattern.compile("[A-Za-z0-9_-]+");

    private final MarmotGraphClient client;

    @Override
    public boolean supportsParameter(MethodParameter parameter) {
        return (parameter.hasParameterAnnotation(AuthenticatedClient.class) && MarmotGraphClient.class.equals(parameter.getParameterType()))
                || (parameter.hasParameterAnnotation(UserKey.class) && String.class.equals(parameter.getParameterType()));
    }

    @Override
    public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer, NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
        String token = bearerToken(webRequest.getHeader(HttpHeaders.AUTHORIZATION));
        String effectiveTenant = parameter.getContainingClass().isAnnotationPresent(AcrossTenants.class) ? null
                : requestedTenant(webRequest.getHeader(TENANT_HEADER));
        if (parameter.hasParameterAnnotation(UserKey.class)) {
            // What is listed to the user depends on the tenant - the keys therefore differ by tenant
            return effectiveTenant != null ? userKey(token) + ":" + effectiveTenant : userKey(token);
        }
        MarmotGraphClient authenticated = client.withToken(token);
        return effectiveTenant != null ? authenticated.withTenant(effectiveTenant) : authenticated;
    }

    /**
     * @param selected the tenant selected by the user - null if there is no selection
     * @return the tenant to pass on to the core - null if there is none (no selection or "default")
     */
    static String requestedTenant(String selected) {
        if (selected == null || selected.isBlank()) {
            return null;
        }
        String name = selected.strip();
        if (!TENANT_NAME.matcher(name).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tenant names may only contain letters, digits, \"-\" and \"_\"");
        }
        return DEFAULT_TENANT.equals(name) ? null : name;
    }

    public static String userKey(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }

    static String bearerToken(String authorization) {
        String token = authorization != null && authorization.regionMatches(true, 0, BEARER_PREFIX, 0, BEARER_PREFIX.length()) ? authorization.substring(BEARER_PREFIX.length()).trim() : "";
        if (token.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "A bearer token is required");
        }
        return token;
    }

}
