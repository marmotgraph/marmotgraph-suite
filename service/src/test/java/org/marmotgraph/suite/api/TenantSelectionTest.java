package org.marmotgraph.suite.api;

import org.junit.jupiter.api.Test;
import org.marmotgraph.sdk.MarmotGraphApiException;
import org.marmotgraph.sdk.MarmotGraphClient;
import org.marmotgraph.sdk.model.TenantDefinition;
import org.marmotgraph.sdk.resources.TenantsResource;
import org.mockito.Mockito;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.when;

class TenantSelectionTest {

    @Test
    void theTenantsListedToTheUserAreProvidedWithTheirTitles() {
        MarmotGraphClient client = Mockito.mock(MarmotGraphClient.class);
        TenantsResource tenants = Mockito.mock(TenantsResource.class);
        when(client.tenants()).thenReturn(tenants);
        when(tenants.list()).thenReturn(List.of("default", "acme", "broken"));
        when(tenants.get("default")).thenReturn(new TenantDefinition("MarmotGraph", null, null, null, null));
        when(tenants.get("acme")).thenReturn(new TenantDefinition("ACME Knowledge Graph", null, null, null, null));
        when(tenants.get("broken")).thenThrow(new MarmotGraphApiException(500, "Internal Server Error", null, null));

        assertEquals(List.of(new TenantSelection.TenantOption("default", "MarmotGraph"),
                        new TenantSelection.TenantOption("acme", "ACME Knowledge Graph"), new TenantSelection.TenantOption("broken", null)),
                new TenantSelection().list(client));
    }

}
