package com.medidispatch.sim;

import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.domain.ResourceType;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * Made-up profiles for the simulated fleet: a Karnataka-style vehicle number for ambulances, the people on board,
 * the equipment, and a connecting line ({@code +91 80 4700 nnnn}), as the body of
 * {@code PUT /api/units/{id}/profile}. Everything is synthetic; the numbers belong to nobody.
 *
 * <p>Who is on board, by type: an ALS ambulance carries its driver and a paramedic, a BLS ambulance its driver and an
 * EMT; a nurse or doctor travels alone (the "driver" on file is the person themselves).
 */
final class UnitProfiles {

    /** The first connecting line handed out; each unit gets the next one, so no two units share a line. */
    static final int FIRST_LINE = 2001;

    // Bangalore's RTO codes (KA 01 Koramangala, KA 02 Rajajinagar, KA 03 Indiranagar, KA 04 Yeshwanthpur, ...)
    private static final int[] RTO = {1, 2, 3, 4, 5, 41, 50, 51, 53};
    // number plates skip I and O, which look like 1 and 0
    private static final String PLATE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

    private UnitProfiles() {}

    /**
     * @param units the fleet, in the order the lines are handed out
     * @param dice  the randomness to use (its own, so the rest of the city does not change)
     * @return each unit's profile body, by unit id, in the fleet's order
     */
    static Map<String, Map<String, Object>> forFleet(List<Resource> units, Random dice) {
        Map<String, Map<String, Object>> profiles = new LinkedHashMap<>();
        for (int i = 0; i < units.size(); i++) {
            Resource unit = units.get(i);
            profiles.put(unit.id(), profile(unit, FIRST_LINE + i, dice));
        }
        return profiles;
    }

    /**
     * @param n the line's last four digits
     * @return the connecting line, for example {@code +91 80 4700 2001}
     */
    static String line(int n) {
        return String.format("+91 80 4700 %04d", n);
    }

    // one unit's body: vehicle (ambulances only), line, staff, equipment
    private static Map<String, Object> profile(Resource unit, int lineNumber, Random dice) {
        String name = unit.driver().isPresent() ? unit.driver().get().name() : BangaloreCity.randomName(dice);
        List<Map<String, Object>> staff = new ArrayList<>();
        List<String> equipment;
        ResourceType type = unit.type();
        if (type == ResourceType.AMBULANCE_ALS) {
            staff.add(person(name, "DRIVER", "Commercial driving licence, first-aid trained"));
            staff.add(person(BangaloreCity.randomName(dice), "PARAMEDIC",
                    pick(new String[] {"Diploma in Paramedicine", "B.Sc Emergency Medical Technology"}, dice)));
            equipment = List.of("Defibrillator", "Ventilator", "Cardiac monitor", "Oxygen", "Drug kit", "Stretcher");
        } else if (type == ResourceType.AMBULANCE_BLS) {
            staff.add(person(name, "DRIVER", "Commercial driving licence, first-aid trained"));
            staff.add(person(BangaloreCity.randomName(dice), "EMT", "EMT-Basic certificate"));
            equipment = List.of("Oxygen", "First-aid kit", "Splints", "Stretcher");
        } else if (type == ResourceType.NURSE) {
            staff.add(person(name, "NURSE", pick(new String[] {"B.Sc Nursing", "GNM Diploma in Nursing"}, dice)));
            equipment = List.of("Blood pressure monitor", "Pulse oximeter", "Glucometer", "Dressing kit");
        } else if (type == ResourceType.DOCTOR) {
            staff.add(person(name, "DOCTOR", pick(new String[] {"MBBS, MD Emergency Medicine",
                    "MBBS, DNB Family Medicine", "MBBS, Diploma in Emergency Care"}, dice)));
            equipment = List.of("Portable ECG", "Pulse oximeter", "Emergency drug kit", "Glucometer");
        } else {
            staff.add(person(name, "DRIVER", null));
            equipment = List.of();
        }

        Map<String, Object> body = new LinkedHashMap<>();
        if (type.canCarryPatient()) {
            body.put("vehicleNumber", vehicleNumber(dice));
        }
        body.put("connectLine", line(lineNumber));
        body.put("staff", staff);
        body.put("equipment", equipment);
        return body;
    }

    // like a real plate: KA 01 AB 1234
    private static String vehicleNumber(Random dice) {
        char a = PLATE_LETTERS.charAt(dice.nextInt(PLATE_LETTERS.length()));
        char b = PLATE_LETTERS.charAt(dice.nextInt(PLATE_LETTERS.length()));
        return String.format("KA %02d %c%c %04d", RTO[dice.nextInt(RTO.length)], a, b, 1000 + dice.nextInt(9000));
    }

    private static Map<String, Object> person(String name, String role, String qualification) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("name", name);
        p.put("role", role);
        if (qualification != null) {
            p.put("qualification", qualification);
        }
        return p;
    }

    private static String pick(String[] options, Random dice) {
        return options[dice.nextInt(options.length)];
    }
}
