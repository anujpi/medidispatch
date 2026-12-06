package com.medidispatch.core.domain;

/**
 * When a blood sugar was taken, which changes what counts as normal: fasting (or just before a meal) should be
 * lower than after a meal.
 */
public enum MealTiming {
    FASTING, BEFORE_MEAL, AFTER_MEAL, ANY_TIME
}
