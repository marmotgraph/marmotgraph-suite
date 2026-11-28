package org.marmotgraph.suite.auth;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Marks a controller whose {@link AuthenticatedClient}s don't work within the tenant the user selected - e.g. the
 * administration, which manages the setup of the whole core (all spaces, the tenants themselves, ...) and therefore
 * mustn't be limited to the spaces of a tenant.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
public @interface AcrossTenants {
}
