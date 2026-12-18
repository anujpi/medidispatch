package com.medidispatch.service.auth;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The forwarded address is believed only from our own proxy. */
class ClientAddressTest {

    @Test
    void aPrivatePeerIsTrustedToSayWhoAsked() {
        assertEquals("203.0.113.9", ClientAddress.of("172.18.0.4", "203.0.113.9"));
        assertEquals("203.0.113.9", ClientAddress.of("127.0.0.1", "203.0.113.9"));
        assertEquals("203.0.113.9", ClientAddress.of("10.1.2.3", "1.1.1.1, 203.0.113.9"));   // the last entry counts
        assertEquals("203.0.113.9", ClientAddress.of("0:0:0:0:0:0:0:1", "203.0.113.9"));
    }

    @Test
    void aPublicPeerCannotChooseItsAddress() {
        assertEquals("198.51.100.7", ClientAddress.of("198.51.100.7", "1.2.3.4"));
    }

    @Test
    void noHeaderMeansThePeer() {
        assertEquals("172.18.0.4", ClientAddress.of("172.18.0.4", null));
        assertEquals("172.18.0.4", ClientAddress.of("172.18.0.4", "  "));
    }

    @Test
    void whichAddressesAreOurOwn() {
        assertTrue(ClientAddress.isInternal("192.168.1.5"));
        assertTrue(ClientAddress.isInternal("172.31.0.1"));
        assertTrue(ClientAddress.isInternal("fd12:3456::1"));
        assertFalse(ClientAddress.isInternal("172.32.0.1"));
        assertFalse(ClientAddress.isInternal("8.8.8.8"));
        assertFalse(ClientAddress.isInternal("evil.example.com"));
        assertFalse(ClientAddress.isInternal(null));
    }
}
