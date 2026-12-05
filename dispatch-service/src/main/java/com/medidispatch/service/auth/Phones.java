package com.medidispatch.service.auth;

/**
 * One way to compare phone numbers: digits only, the last 10 of them. "+91 98450 12345", "098450-12345" and
 * "9845012345" are the same number. (Indian mobile and landline numbers are 10 digits after the country or trunk
 * prefix.)
 */
public final class Phones {

    private Phones() {}

    /**
     * @param phone a number as someone typed it, or null
     * @return its last 10 digits, fewer if it has fewer, or "" for null
     */
    public static String normalise(String phone) {
        if (phone == null) {
            return "";
        }
        StringBuilder digits = new StringBuilder();
        for (char c : phone.toCharArray()) {
            if (Character.isDigit(c)) {
                digits.append(c);
            }
        }
        return digits.length() > 10 ? digits.substring(digits.length() - 10) : digits.toString();
    }
}
