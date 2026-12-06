package com.medidispatch.core.domain;

/**
 * What a member measured themselves with a meter at home (step 3), as opposed to what their band sends.
 * <ul>
 *   <li>{@code BLOOD_SUGAR}: in mg/dL, with a {@link MealTiming}.</li>
 *   <li>{@code BLOOD_PRESSURE}: two numbers in mmHg, the upper (systolic) and the lower (diastolic).</li>
 *   <li>{@code PULSE}: beats per minute.</li>
 *   <li>{@code OXYGEN}: blood oxygen saturation in percent.</li>
 *   <li>{@code TEMPERATURE}: degrees Celsius.</li>
 * </ul>
 */
public enum ReadingKind {
    BLOOD_SUGAR, BLOOD_PRESSURE, PULSE, OXYGEN, TEMPERATURE
}
