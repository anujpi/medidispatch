package com.medidispatch.service.api;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class ControlRoomControllerTest {

    @Test
    void theConfiguredNumberIsGivenOutAndABlankOneIsNoNumber() {
        assertEquals("+91 80 0000 0000", new ControlRoomController(" +91 80 0000 0000 ").find().phone());
        assertNull(new ControlRoomController("  ").find().phone());
    }
}
