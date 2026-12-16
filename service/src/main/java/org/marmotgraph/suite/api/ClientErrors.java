package org.marmotgraph.suite.api;

import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.UserInfo;
import org.marmotgraph.suite.auth.AuthenticatedClient;
import org.marmotgraph.suite.auth.AuthenticatedClientResolver;
import org.marmotgraph.suite.auth.UserKey;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Logs the errors which occurred in the UI of the users (e.g. a component which failed to render) - next to the log of
 * the service, so both are collected in one place. Every report is logged with an id the user can refer to when
 * contacting support. The stack traces are logged as reported (minified) - they can be mapped onto the sources with
 * the source maps of the build of the logged commit.
 */
@RestController
@RequestMapping("/client-errors")
public class ClientErrors {

    /** The logger the reports are written to - to filter (and alert on) them apart from the errors of the service. */
    static final Logger CLIENT_ERRORS = LoggerFactory.getLogger("org.marmotgraph.suite.ClientErrors");

    /** The reports a user can send within a {@link #RATE_WINDOW} - the others are rejected (429). */
    static final int RATE_LIMIT = 10;
    static final Duration RATE_WINDOW = Duration.ofMinutes(1);
    /** The requests larger than this are rejected (413) - the fields are truncated further when they are logged. */
    static final long MAX_REQUEST_SIZE = 64 * 1024;

    static final int MAX_SHORT = 200;
    static final int MAX_MESSAGE = 2_000;
    static final int MAX_STACK = 10_000;

    /**
     * An error as reported by the UI.
     *
     * @param source         how the error was caught: "render" (error boundary), "error" (uncaught) or "unhandledrejection"
     * @param stack          the stack trace of the error (minified)
     * @param componentStack the components which were rendered when the error occurred - for "render" only
     * @param url            the page the user was on
     * @param commit         the commit of the UI
     * @param note           what the user was doing - optional
     */
    public record ClientError(String source, String message, String stack, String componentStack, String url, String commit, String note) {
    }

    /** @param id the id the report is logged with */
    public record ClientErrorReceipt(String id) {
    }

    private record Window(Instant start, int count) {
    }

    private static final Pattern LINE_BREAKS = Pattern.compile("\\R");
    /** Everything but printable ASCII - and the backslash, so a value doesn't even look like it contained an escape sequence */
    private static final Pattern NOT_PRINTABLE = Pattern.compile("[^\\x20-\\x7E]|\\\\");

    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    /**
     * Logs the error - for authenticated users only (the core validates the token when the user is looked up).
     */
    @PostMapping
    public ClientErrorReceipt report(@AuthenticatedClient MarmotGraphClient client, @UserKey String userKey,
                                     @RequestHeader(value = HttpHeaders.CONTENT_LENGTH, required = false) Long contentLength,
                                     @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String userAgent,
                                     @RequestHeader(value = AuthenticatedClientResolver.TENANT_HEADER, required = false) String tenant,
                                     @RequestBody ClientError error) {
        if (contentLength != null && contentLength > MAX_REQUEST_SIZE) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "The report is too large");
        }
        // Checked before the core is asked for the user - rejected reports don't cause any load on it
        if (!withinRateLimit(userKey)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many reports - please try again later");
        }
        UserInfo user = client.users().me();
        String id = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        CLIENT_ERRORS.error("Client error {}: source={} user={} tenant={} commit={} url={} userAgent={} message={} note={} stack={} componentStack={}",
                id, sanitize(error.source(), MAX_SHORT), sanitize(user != null ? user.userName() : null, MAX_SHORT), sanitize(tenant, MAX_SHORT),
                sanitize(error.commit(), MAX_SHORT), sanitize(error.url(), MAX_MESSAGE), sanitize(userAgent, MAX_MESSAGE),
                sanitize(error.message(), MAX_MESSAGE), sanitize(error.note(), MAX_MESSAGE), sanitize(error.stack(), MAX_STACK),
                sanitize(error.componentStack(), MAX_STACK));
        return new ClientErrorReceipt(id);
    }

    private boolean withinRateLimit(String userKey) {
        Instant now = Instant.now();
        Window window = windows.compute(userKey, (key, current) ->
                current == null || !now.isBefore(current.start().plus(RATE_WINDOW)) ? new Window(now, 1) : new Window(current.start(), current.count() + 1));
        if (windows.size() > 1_000) {
            // The windows of the users who didn't report anything lately are of no use anymore
            windows.values().removeIf(w -> !now.isBefore(w.start().plus(RATE_WINDOW)));
        }
        return window.count() <= RATE_LIMIT;
    }

    /**
     * The value as part of a single log line - truncated and reduced to printable ASCII so a report can't forge log
     * lines of its own (no line breaks, control characters or escape sequences). Line breaks become " | " (to keep the
     * frames of a stack trace apart), double quotes single ones (the values are quoted so their end is unambiguous) and
     * everything else a space - non-ASCII text is scrambled a bit, which is accepted for the sake of a safe log.
     */
    static String sanitize(String value, int maxLength) {
        if (value == null) {
            return "-";
        }
        String truncated = value.length() > maxLength ? value.substring(0, maxLength) + "..." : value;
        String sanitized = LINE_BREAKS.matcher(truncated).replaceAll(" | ").replace('"', '\'');
        return '"' + NOT_PRINTABLE.matcher(sanitized).replaceAll(" ") + '"';
    }

}
