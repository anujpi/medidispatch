package com.medidispatch.service.api;

import com.medidispatch.service.DispatchService;
import com.medidispatch.service.NotFoundException;
import com.medidispatch.service.auth.DeviceKeys;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Pairing patients' wearables (SEC2b), for the control room only: pair a device (its key is in the answer, once),
 * list a patient's devices, switch one off.
 */
@RestController
@RequestMapping("/api")
public class DeviceController {

    private final DeviceKeys keys;
    private final DispatchService service;

    /**
     * @param keys    the device keys
     * @param service where patients are looked up
     */
    public DeviceController(DeviceKeys keys, DispatchService service) {
        this.keys = keys;
        this.service = service;
    }

    /**
     * {@code POST /api/patients/{id}/devices}: pairs a new device. 201 with the key, shown this once; 404 for an
     * unknown patient.
     *
     * @param id the patient
     * @return the device's id and key
     */
    @PreAuthorize("@access.operator('pair a device')")
    @PostMapping("/patients/{id}/devices")
    @ResponseStatus(HttpStatus.CREATED)
    public DeviceKeys.Paired pair(@PathVariable String id) {
        if (service.findPatient(id).isEmpty()) {
            throw new NotFoundException("No patient with id " + id);
        }
        return keys.pair(id);
    }

    /**
     * {@code GET /api/patients/{id}/devices}: the patient's devices, without keys.
     *
     * @param id the patient
     * @return the devices, oldest first
     */
    @PreAuthorize("@access.operator('see a patient''s devices')")
    @GetMapping("/patients/{id}/devices")
    public List<DeviceKeys.Device> devices(@PathVariable String id) {
        return keys.of(id);
    }

    /**
     * {@code DELETE /api/devices/{id}}: switches a device off; its key stops working at once. 404 if there is no
     * such device or it is already off.
     *
     * @param id the device
     */
    @PreAuthorize("@access.operator('switch off a device')")
    @DeleteMapping("/devices/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@PathVariable String id) {
        if (!keys.revoke(id)) {
            throw new NotFoundException("No device " + id + " that is switched on");
        }
    }
}
