package com.medidispatch.sim;

import com.medidispatch.core.domain.Capability;
import com.medidispatch.core.domain.Contact;
import com.medidispatch.core.domain.Facility;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.PersonDetails;
import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.Sex;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

/**
 * A synthetic city laid over real Bangalore: hospitals and clinics at real neighbourhoods (with MADE-UP names and
 * phone numbers), units based at them with generated drivers, and generated patients living inside the city's edges.
 * <p>
 * Everything random comes from the config's seed, so the same seed gives the same city. No real person, hospital or
 * phone number is meant; any match is a coincidence.
 */
final class BangaloreCity {

    /** Southern edge (Electronic City). */
    static final double MIN_LATITUDE = 12.83;
    /** Northern edge (beyond Hebbal). */
    static final double MAX_LATITUDE = 13.10;
    /** Western edge (beyond Yeshwanthpur). */
    static final double MIN_LONGITUDE = 77.48;
    /** Eastern edge (Whitefield). */
    static final double MAX_LONGITUDE = 77.78;

    /** Six hospitals and four clinics at real neighbourhoods, with made-up names. */
    static final List<Facility> FACILITIES = List.of(
            hospital("blr-h-koramangala", "Koramangala General Hospital", 12.9352, 77.6245,
                    Set.of(Capability.TRAUMA, Capability.CARDIAC), "+91 80 4100 1001"),
            hospital("blr-h-jayanagar", "Jayanagar Heart & Stroke Centre", 12.9250, 77.5938,
                    Set.of(Capability.CARDIAC, Capability.STROKE), "+91 80 4100 1002"),
            hospital("blr-h-whitefield", "Whitefield City Hospital", 12.9698, 77.7500,
                    Set.of(Capability.TRAUMA), "+91 80 4100 1003"),
            hospital("blr-h-hebbal", "Hebbal Medical Centre", 13.0358, 77.5970,
                    Set.of(Capability.STROKE, Capability.PAEDIATRIC), "+91 80 4100 1004"),
            hospital("blr-h-malleshwaram", "Malleshwaram Children's Hospital", 13.0031, 77.5643,
                    Set.of(Capability.PAEDIATRIC), "+91 80 4100 1005").asChildrenOnly(),
            hospital("blr-h-ecity", "Electronic City Hospital", 12.8452, 77.6602,
                    Set.of(), "+91 80 4100 1006"),
            clinic("blr-c-indiranagar", "Indiranagar Clinic", 12.9784, 77.6408, "+91 80 4200 2001"),
            clinic("blr-c-yeshwanthpur", "Yeshwanthpur Clinic", 13.0280, 77.5409, "+91 80 4200 2002"),
            clinic("blr-c-banashankari", "Banashankari Clinic", 12.9255, 77.5468, "+91 80 4200 2003"),
            clinic("blr-c-marathahalli", "Marathahalli Clinic", 12.9591, 77.6974, "+91 80 4200 2004"));

    private static final String[] WOMEN = {"Asha", "Lakshmi", "Kavya", "Divya", "Meera", "Ananya", "Shwetha", "Pooja",
            "Sunitha", "Rekha", "Nandini", "Bhavana"};
    private static final String[] MEN = {"Ravi", "Suresh", "Manjunath", "Prakash", "Arjun", "Kiran", "Naveen", "Rahul",
            "Vinay", "Ganesh", "Mahesh", "Santosh"};
    private static final String[] SURNAMES = {"Rao", "Gowda", "Reddy", "Shetty", "Kumar", "Nair", "Iyer", "Hegde",
            "Patil", "Murthy", "Sharma", "Naidu"};

    private BangaloreCity() {}

    /**
     * Everything to register, in the order it must be registered (units need their base first).
     *
     * @param facilities the hospitals and clinics
     * @param units      the units, each based at a facility and standing at its base, with a driver
     * @param patients   the patients, with their details and (for most) an emergency contact
     * @param medical    each patient's medical profile and record body, by patient id
     * @param profiles   each unit's profile body (vehicle, staff, equipment, connecting line), by unit id
     */
    record Plan(List<Facility> facilities, List<Resource> units, List<Patient> patients,
                Map<String, MedicalProfiles.Assigned> medical, Map<String, Map<String, Object>> profiles) {}

    /**
     * Lays out the city for a config: its patient and unit counts and its seed. Ambulances are spread over the
     * hospitals, nurses and doctors over the clinics, one after another.
     *
     * @param config the counts and the seed
     * @return what to register
     */
    static Plan plan(LiveConfig config) {
        Random dice = new Random(config.seed());
        List<Facility> hospitals = new ArrayList<>();
        List<Facility> clinics = new ArrayList<>();
        for (Facility f : FACILITIES) {
            if (f.isHospital()) {
                hospitals.add(f);
            } else {
                clinics.add(f);
            }
        }
        // each unit type has its own randomness, and the patients have theirs: raising a count only ADDS units at
        // the end, every unit and patient already there stays exactly the same (so a running city can grow)
        List<Resource> units = new ArrayList<>();
        addUnits(units, "als", ResourceType.AMBULANCE_ALS, config.alsCount(), hospitals, new Random(config.seed() + 1));
        addUnits(units, "bls", ResourceType.AMBULANCE_BLS, config.blsCount(), hospitals, new Random(config.seed() + 2));
        addUnits(units, "nurse", ResourceType.NURSE, config.nurseCount(), clinics, new Random(config.seed() + 3));
        addUnits(units, "doctor", ResourceType.DOCTOR, config.doctorCount(), clinics, new Random(config.seed() + 4));

        List<Patient> patients = new ArrayList<>();
        for (int i = 1; i <= config.patientCount(); i++) {
            Contact emergency = dice.nextDouble() < 0.7 ? randomContact(dice) : null;
            patients.add(new Patient(String.format("p%03d", i), randomPoint(dice), randomDetails(dice), emergency)
                    .withPhone(patientPhone(i)));
        }

        // the records use their own randomness, so the city's layout stays exactly what the seed gave before
        Random records = new Random(config.seed() + 7);
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Kolkata"));
        Map<String, MedicalProfiles.Assigned> medical = new LinkedHashMap<>();
        for (Patient p : patients) {
            MedicalProfiles.Assigned assigned = MedicalProfiles.assign(records, p.details().orElseThrow().age(), today);
            p.setSpo2TargetLowered(assigned.profile().spo2TargetLowered());
            medical.put(p.id(), assigned);
        }
        // the unit profiles too: their own randomness, so adding them changed nothing above
        Map<String, Map<String, Object>> profiles = UnitProfiles.forFleet(units, new Random(config.seed() + 11));
        return new Plan(FACILITIES, units, patients, medical, profiles);
    }

    /**
     * @param dice the randomness to use
     * @return a point anywhere inside the city's edges
     */
    static Location randomPoint(Random dice) {
        double lat = MIN_LATITUDE + dice.nextDouble() * (MAX_LATITUDE - MIN_LATITUDE);
        double lon = MIN_LONGITUDE + dice.nextDouble() * (MAX_LONGITUDE - MIN_LONGITUDE);
        return new Location(lat, lon);
    }

    /**
     * @param where a point
     * @return {@code true} if it is inside the city's edges
     */
    static boolean inside(Location where) {
        return where.latitude() >= MIN_LATITUDE && where.latitude() <= MAX_LATITUDE
                && where.longitude() >= MIN_LONGITUDE && where.longitude() <= MAX_LONGITUDE;
    }

    // one unit after another goes to the next base in the list, so the fleet is spread evenly
    private static void addUnits(List<Resource> units, String prefix, ResourceType type, int count,
                                 List<Facility> bases, Random dice) {
        for (int i = 1; i <= count; i++) {
            Facility base = bases.get((i - 1) % bases.size());
            Contact drawn = randomContact(dice);   // the draw is kept so nothing else shifts; only the number is fixed
            Contact driver = new Contact(drawn.name(), driverPhone(units.size() + 1));
            units.add(new Resource(prefix + "-" + i, type, base.location(), base.id(), driver));
        }
    }

    // mostly adults of 30 to 85, about one in ten a child
    private static PersonDetails randomDetails(Random dice) {
        Sex sex = dice.nextDouble() < 0.02 ? Sex.OTHER : (dice.nextBoolean() ? Sex.FEMALE : Sex.MALE);
        int age = dice.nextDouble() < 0.1 ? dice.nextInt(18) : 30 + dice.nextInt(56);
        String first = sex == Sex.MALE ? pick(MEN, dice) : pick(WOMEN, dice);
        return new PersonDetails(first + " " + pick(SURNAMES, dice), age, sex);
    }

    /**
     * The phone patient number {@code n} signs in with: +91 70000 then n in five digits (p001 is +91 70000 00001).
     * Starts with 7, so it never matches a made-up mobile (those start with 9).
     *
     * @param n the patient's number (1 for p001)
     * @return the phone
     */
    static String patientPhone(int n) {
        return String.format("+91 70000 %05d", n);
    }

    /**
     * The phone the driver of unit number {@code n} (in plan order: ALS, BLS, nurses, doctors) signs in with: +91
     * 71000 then n in five digits, so the first ambulance driver is +91 71000 00001.
     *
     * @param n the unit's place in the plan, from 1
     * @return the phone
     */
    static String driverPhone(int n) {
        return String.format("+91 71000 %05d", n);
    }

    private static Contact randomContact(Random dice) {
        return new Contact(randomName(dice), randomMobile(dice));
    }

    /**
     * @param dice the randomness to use
     * @return a made-up full name, a woman's or a man's at even odds, for example "Meena Shetty"
     */
    static String randomName(Random dice) {
        String first = dice.nextBoolean() ? pick(WOMEN, dice) : pick(MEN, dice);
        return first + " " + pick(SURNAMES, dice);
    }

    // a made-up mobile number in the Indian format: +91, then 10 digits starting with 9
    private static String randomMobile(Random dice) {
        return String.format("+91 9%04d %05d", dice.nextInt(10_000), dice.nextInt(100_000));
    }

    private static String pick(String[] names, Random dice) {
        return names[dice.nextInt(names.length)];
    }

    private static Facility hospital(String id, String name, double lat, double lon, Set<Capability> capabilities,
                                     String phone) {
        return Facility.hospital(id, name, new Location(lat, lon), capabilities, true).withPhone(phone);
    }

    private static Facility clinic(String id, String name, double lat, double lon, String phone) {
        return Facility.clinic(id, name, new Location(lat, lon)).withPhone(phone);
    }
}
