package com.medidispatch.service.api;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * How a crew reaches the control room by voice, for when their screen cannot send anything.
 */
@RestController
public class ControlRoomController {

    private final String phone;

    /**
     * @param phone {@code medidispatch.control-room-phone}; blank means there is no number to call
     */
    public ControlRoomController(@Value("${medidispatch.control-room-phone:}") String phone) {
        this.phone = phone.isBlank() ? null : phone.strip();
    }

    /**
     * The control room's number.
     *
     * @param phone the number, or {@code null} when none is configured
     */
    public record ControlRoom(String phone) {
    }

    /**
     * {@code GET /api/control-room}: the number to ring. For crews and the control room.
     *
     * @return the number, {@code null} when none is configured
     */
    @PreAuthorize("@access.crew()")
    @GetMapping("/api/control-room")
    public ControlRoom find() {
        return new ControlRoom(phone);
    }
}
