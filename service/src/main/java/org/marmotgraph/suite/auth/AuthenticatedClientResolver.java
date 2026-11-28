package org.marmotgraph.suite.auth;

import org.marmotgraph.sdk.MarmotGraphClient;
import org.springframework.beans.factory.annotation.Value;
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

/**
 * Resolves the {@link AuthenticatedClient} parameters by deriving a client with the bearer token of the request from
 * the (unauthenticated) {@link MarmotGraphClient} - the derived client shares the connection pool with it. Also
 * resolves the {@link UserKey} parameters by hashing the bearer token.
 * <p>
 * If the suite serves a tenant (other than "default"), the client works within it: the core restricts the read
 * operations to the spaces of the tenant (and the private space of the user). Controllers annotated with
 * {@link AcrossTenants} get a client without tenant.
 */
@Component
public class AuthenticatedClientResolver implements HandlerMethodArgumentResolver {

    private static final String BEARER_PREFIX = "Bearer ";

    /**
     * The tenant the core falls back to - working within it doesn't restrict anything, so it isn't passed on.
     */
    static final String DEFAULT_TENANT = "default";

    private final MarmotGraphClient client;

    /**
     * The tenant passed on to the core - null if there is none
     */
    private final String tenant;

    public AuthenticatedClientResolver(MarmotGraphClient client, @Value("${org.marmotgraph.tenant:default}") String tenant) {
        this.client = client;
        this.tenant = coreTenant(tenant);
    }

    @Override
    public boolean supportsParameter(MethodParameter parameter) {
        return (parameter.hasParameterAnnotation(AuthenticatedClient.class) && MarmotGraphClient.class.equals(parameter.getParameterType()))
                || (parameter.hasParameterAnnotation(UserKey.class) && String.class.equals(parameter.getParameterType()));
    }

    @Override
    public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer, NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
        String token = bearerToken(webRequest.getHeader(HttpHeaders.AUTHORIZATION));
        if (parameter.hasParameterAnnotation(UserKey.class)) {
            return userKey(token);
        }
        MarmotGraphClient authenticated = client.withToken(token);
        return tenant != null && !parameter.getContainingClass().isAnnotationPresent(AcrossTenants.class) ? authenticated.withTenant(tenant) : authenticated;
    }

    /**
     * @return the tenant to pass on to the core - null if none is configured or if it is the default tenant
     */
    static String coreTenant(String tenant) {
        String name = tenant != null ? tenant.strip() : "";
        return name.isEmpty() || DEFAULT_TENANT.equals(name) ? null : name;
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
