package com.medidispatch.service;

import com.medidispatch.core.domain.Contact;

import java.util.List;

/**
 * Who and what a unit is: the vehicle, the people on board, the equipment it carries, and the connecting line that
 * rings the crew. It describes the unit to people (the control room's hover card) and is never read by dispatch,
 * which is why it lives in the service and not on the engine's {@code Resource}.
 *
 * <p>The connecting line is the only number shown for a unit. Calling it reaches a switchboard that rings whoever is
 * on board, so personal phone numbers never leave the service.
 *
 * @param vehicleNumber the registration plate, for example "KA 01 AB 1234"; null for a nurse or doctor on foot
 * @param connectLine   the number to call the unit on, for example "+91 80 4700 2031"; null if none is given yet
 * @param staff         the people on board, in the order they are shown; never null (missing means nobody listed)
 * @param equipment     what it carries, for example "Defibrillator"; never null
 */
public record UnitProfile(String vehicleNumber, String connectLine, List<StaffMember> staff, List<String> equipment) {

    /** The most people listed on one unit. */
    public static final int MAX_STAFF = 6;
    /** The most pieces of equipment listed. */
    public static final int MAX_EQUIPMENT = 20;
    /** The longest text in any field. */
    public static final int MAX_TEXT = 100;

    /**
     * Validates the profile; a missing list becomes an empty one.
     *
     * @throws IllegalArgumentException for a connecting line that is not a phone number, too many people or pieces
     *                                  of equipment, an empty item, or a text that is too long
     */
    public UnitProfile {
        text(vehicleNumber, "vehicleNumber", false);
        if (connectLine != null) {
            Contact.checkPhone(connectLine);
        }
        staff = listOf(staff, "staff", MAX_STAFF);
        equipment = listOf(equipment, "equipment", MAX_EQUIPMENT);
        for (String item : equipment) {
            text(item, "equipment item", true);
        }
    }

    /** @return a profile with nothing in it: what a unit has before anyone fills it in */
    public static UnitProfile empty() {
        return new UnitProfile(null, null, List.of(), List.of());
    }

    /** What a person on board does. */
    public enum StaffRole {
        /** Drives the vehicle. */
        DRIVER,
        /** Emergency medical technician: basic life support. */
        EMT,
        /** Advanced life support: drugs, airway, defibrillation. */
        PARAMEDIC,
        /** A nurse. */
        NURSE,
        /** A doctor. */
        DOCTOR
    }

    /**
     * One person on board. No phone number: people reach them through the unit's connecting line.
     *
     * @param name          for example "Meena S"; required
     * @param role          what they do; required
     * @param qualification for example "B.Sc Nursing" or "MD Emergency Medicine"; optional
     */
    public record StaffMember(String name, StaffRole role, String qualification) {
        /** @throws IllegalArgumentException if the name or role is missing, or a text is too long */
        public StaffMember {
            text(name, "name", true);
            if (role == null) {
                throw new IllegalArgumentException("role is required");
            }
            text(qualification, "qualification", false);
        }
    }

    // null -> empty; too many or a null item refused; an unmodifiable copy kept
    private static <T> List<T> listOf(List<T> items, String name, int max) {
        if (items == null) {
            return List.of();
        }
        if (items.size() > max) {
            throw new IllegalArgumentException(name + " has more than " + max + " items");
        }
        for (T item : items) {
            if (item == null) {
                throw new IllegalArgumentException(name + " has an empty item");
            }
        }
        return List.copyOf(items);
    }

    private static void text(String value, String name, boolean required) {
        if (value == null || value.isBlank()) {
            if (required) {
                throw new IllegalArgumentException(name + " is required");
            }
            return;
        }
        if (value.length() > MAX_TEXT) {
            throw new IllegalArgumentException(name + " is at most " + MAX_TEXT + " characters");
        }
    }
}
