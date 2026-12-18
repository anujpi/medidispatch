package com.medidispatch.service.auth;

import jakarta.servlet.http.HttpServletRequest;

import java.net.InetAddress;
import java.net.UnknownHostException;

/**
 * Who is really asking. Behind nginx every request comes from nginx's own address, so the limits would be shared by
 * everyone; nginx writes the browser's address into {@code X-Forwarded-For} (it overwrites, never appends). That
 * header is believed only when the direct peer is a loopback or private address, i.e. our own proxy: from anywhere
 * else a client could write any address it likes and get a fresh allowance every request.
 */
public final class ClientAddress {

    private ClientAddress() {}

    /**
     * @param http the request
     * @return the address to count limits against
     */
    public static String of(HttpServletRequest http) {
        return of(http.getRemoteAddr(), http.getHeader("X-Forwarded-For"));
    }

    /**
     * @param peer      the address of the direct connection
     * @param forwarded the X-Forwarded-For header, or null
     * @return the last forwarded address if the peer is a private or loopback address, else the peer
     */
    public static String of(String peer, String forwarded) {
        if (forwarded == null || forwarded.isBlank() || !isInternal(peer)) {
            return peer;
        }
        // the last entry is the one our own proxy added; earlier ones could have come from the client
        String[] parts = forwarded.split(",");
        String last = parts[parts.length - 1].strip();
        return last.isEmpty() ? peer : last;
    }

    /** True for 127.x, ::1, 10/8, 172.16/12, 192.168/16, 169.254/16 and fc00::/7. */
    static boolean isInternal(String address) {
        try {
            // literal addresses only: getByName on a literal does no DNS lookup
            if (address == null || !address.matches("[0-9a-fA-F:.]+")) {
                return false;
            }
            InetAddress a = InetAddress.getByName(address);
            if (a.isLoopbackAddress() || a.isSiteLocalAddress() || a.isLinkLocalAddress()) {
                return true;
            }
            byte[] b = a.getAddress();
            return b.length == 16 && (b[0] & 0xFE) == 0xFC;
        } catch (UnknownHostException e) {
            return false;
        }
    }
}
